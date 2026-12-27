// entity.js — The Signalman (v1.1 rebuild)
// 3:17 — The Last Local
//
// A ~2.35 m gaunt station-master, NOT a veiled figure: squared shoulders with
// maroon epaulettes, a tall peaked cap (wide flat crown, maroon band, long
// polished peak, brass badge, chin strap), a shadowed angular face (brow
// ridge, sunken glowing eyes, cheekbones, nose, hinged jaw, grey sideburns —
// no pale oval, no wimple, no veil), shirt + tie under a double-breasted
// coat with two columns of brass buttons and a whistle chain, and a coat
// that ends in segmented tattered tails open at the front so trouser legs
// and boots show below — no A-line robe cone. One hand carries the caged
// signal lamp on a chain; the other arm hangs far too long with two-joint
// elongated fingers. No external assets — primitives plus two small in-file
// canvas textures. Group origin at the feet (y = 0 ground), faces +Z.
//
// Interface (unchanged, driven by main.js):
//   { group, setLampColor(hex), setAggression(0..1), update(dt, t, speed01),
//     scarePose() }  and group.userData.lampLight.

const AMBER = 0xffa63d;

// ---------------------------------------------------------------------------
// Small canvas textures (guarded so the module also loads headlessly)
// ---------------------------------------------------------------------------

function makeCoatTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  // Blue-black uniform cloth — light enough to separate from fog/black.
  g.fillStyle = '#232a31';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    const w = 1 + Math.random() * 5;
    const len = 40 + Math.random() * 216;
    const dark = Math.random() < 0.7;
    g.fillStyle = dark
      ? `rgba(5,8,10,${0.10 + Math.random() * 0.22})`
      : `rgba(120,132,140,${0.04 + Math.random() * 0.07})`;
    g.fillRect(x, Math.random() * 60, w, len);
  }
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

// Limb segment hanging down -Y from its pivot.
function limb(THREE, mat, rTop, rBottom, length, radial = 10) {
  const pivot = new THREE.Group();
  pivot.add(mesh(
    THREE,
    new THREE.CylinderGeometry(rTop, rBottom, length, radial),
    mat, 0, -length / 2, 0,
  ));
  return pivot;
}

// Tattered coat-tail panel: trapezoid with a jagged pointed hem, extruded
// thin, hanging down -Y from its top edge (the pivot).
function coatPanel(THREE, mat, width, length, seed) {
  const s = new THREE.Shape();
  const hw = width / 2;
  s.moveTo(-hw * 0.82, 0);
  s.lineTo(hw * 0.82, 0);
  s.lineTo(hw, -length * 0.82);
  // Jagged hem: alternating points and notches, deterministic per seed.
  const teeth = 5;
  for (let i = 0; i <= teeth; i++) {
    const x = hw - (i / teeth) * width;
    const dip = (i % 2 === 0)
      ? length * (0.94 + 0.06 * Math.abs(Math.sin(seed + i * 1.7)))
      : length * (0.84 + 0.05 * Math.abs(Math.cos(seed + i * 2.3)));
    s.lineTo(x, -dip);
  }
  s.lineTo(-hw, -length * 0.82);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.016, bevelEnabled: false,
  });
  geo.translate(0, 0, -0.008);
  const m = mesh(THREE, geo, mat);
  m.receiveShadow = true;
  return m;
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
    color: coatTex ? 0xc9d2d8 : 0x232a31,
    roughness: 0.82, metalness: 0.06, side: THREE.DoubleSide,
  });
  if (coatTex) coatMat.map = coatTex;
  const coatDarkMat = new THREE.MeshStandardMaterial({
    color: 0x141a1f, roughness: 0.86, metalness: 0.05, side: THREE.DoubleSide,
  });
  const maroonMat = new THREE.MeshStandardMaterial({
    color: 0x47181d, roughness: 0.8, metalness: 0.05, // cap band / epaulettes
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x5b5247, roughness: 0.72, metalness: 0.0, // grey-brown, shadowed
  });
  const skinDarkMat = new THREE.MeshStandardMaterial({
    color: 0x4c443b, roughness: 0.8, metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x656763, roughness: 0.95, metalness: 0.0, // grey sideburns
  });
  const socketMat = new THREE.MeshStandardMaterial({
    color: 0x0a0908, roughness: 1.0, metalness: 0.0,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x1a0d02, emissive: AMBER, emissiveIntensity: 1.6,
    roughness: 0.4, metalness: 0.0,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x120b09, roughness: 1.0, metalness: 0.0,
  });
  const teethMat = new THREE.MeshStandardMaterial({
    color: 0x9a927e, roughness: 0.6, metalness: 0.0,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0x7d8489, roughness: 0.9, metalness: 0.0, // dirty grey shirt
  });
  const tieMat = new THREE.MeshStandardMaterial({
    color: 0x3d1a1e, roughness: 0.85, metalness: 0.0,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xa37c38, roughness: 0.34, metalness: 0.88,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2c2f31, roughness: 0.52, metalness: 0.72,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x151d24, roughness: 0.78, metalness: 0.06,
  });
  const peakMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d0e, roughness: 0.22, metalness: 0.25, // polished peak
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x42201a, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x1e262e, roughness: 0.86, metalness: 0.05, side: THREE.DoubleSide,
  });
  const panelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161d24, roughness: 0.88, metalness: 0.05, side: THREE.DoubleSide,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x272b2f, roughness: 0.92, metalness: 0.0,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x100f10, roughness: 0.32, metalness: 0.12,
  });
  const lampCoreMat = new THREE.MeshStandardMaterial({
    color: AMBER, emissive: AMBER, emissiveIntensity: 2.6,
    roughness: 0.4, metalness: 0.0,
  });
  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: AMBER, emissive: AMBER, emissiveIntensity: 0.85,
    transparent: true, opacity: 0.35, roughness: 0.15,
    metalness: 0.0, depthWrite: false,
  });

  // --- Body root (bob / sway / shake applied here) -------------------------
  const body = new THREE.Group();
  group.add(body);

  // --- Legs: visible trousers + boots below the coat tails -----------------
  function makeLeg(side) {
    const hip = limb(THREE, trouserMat, 0.075, 0.058, 0.52);
    hip.position.set(0.105 * side, 1.06, 0);
    const shin = limb(THREE, trouserMat, 0.055, 0.042, 0.48);
    shin.position.y = -0.52;
    hip.add(shin);
    // Boot: shaft + long toe box.
    shin.add(mesh(
      THREE, new THREE.CylinderGeometry(0.052, 0.058, 0.16, 10), shoeMat,
      0, -0.42, 0,
    ));
    const boot = mesh(
      THREE, new THREE.BoxGeometry(0.105, 0.075, 0.32), shoeMat,
      0, -0.515, 0.075,
    );
    shin.add(boot);
    body.add(hip);
    return { hip, shin, boot };
  }
  const legR = makeLeg(-1); // his right = -X when facing +Z
  const legL = makeLeg(1);

  // --- Torso: double-breasted uniform coat ---------------------------------
  const torso = mesh(
    THREE, new THREE.CylinderGeometry(0.205, 0.245, 0.66, 18), coatMat,
    0, 1.55, 0,
  );
  torso.scale.z = 0.76;
  torso.receiveShadow = true;
  body.add(torso);
  // Chest mass, slightly forward — a man's chest, not a cone.
  const chest = mesh(
    THREE, new THREE.SphereGeometry(0.21, 18, 14), coatMat, 0, 1.72, 0.01,
  );
  chest.scale.set(1.08, 0.78, 0.72);
  body.add(chest);
  // Squared shoulder bar.
  const shoulderBar = mesh(
    THREE, new THREE.SphereGeometry(0.16, 16, 12), coatMat, 0, 1.845, 0,
  );
  shoulderBar.scale.set(1.85, 0.52, 0.85);
  body.add(shoulderBar);

  // Epaulettes: maroon shoulder boards with brass button + fringe ticks.
  for (const side of [-1, 1]) {
    const ep = mesh(
      THREE, new THREE.BoxGeometry(0.17, 0.02, 0.105), maroonMat,
      0.235 * side, 1.888, 0,
    );
    ep.rotation.z = -0.10 * side;
    body.add(ep);
    body.add(mesh(
      THREE, new THREE.SphereGeometry(0.017, 8, 8), brassMat,
      0.16 * side, 1.922, 0,
    ));
    for (let i = 0; i < 4; i++) {
      body.add(mesh(
        THREE, new THREE.CylinderGeometry(0.004, 0.004, 0.045, 5), brassMat,
        0.315 * side, 1.865, -0.04 + i * 0.027,
      ));
    }
    // Shoulder cap where the arm joins.
    const capS = mesh(
      THREE, new THREE.SphereGeometry(0.09, 12, 10), coatMat,
      0.27 * side, 1.83, 0,
    );
    capS.scale.set(0.9, 1.05, 0.95);
    body.add(capS);
  }

  // Shirt V + tie between the lapels.
  const shirtShape = new THREE.Shape();
  shirtShape.moveTo(-0.062, 0); shirtShape.lineTo(0.062, 0);
  shirtShape.lineTo(0, -0.30); shirtShape.closePath();
  const shirt = mesh(
    THREE,
    new THREE.ExtrudeGeometry(shirtShape, { depth: 0.012, bevelEnabled: false }),
    shirtMat, 0, 1.875, 0.135,
  );
  shirt.rotation.x = -0.10;
  body.add(shirt);
  const tie = mesh(
    THREE, new THREE.BoxGeometry(0.038, 0.26, 0.014), tieMat, 0, 1.72, 0.158,
  );
  tie.rotation.x = -0.06;
  body.add(tie);
  body.add(mesh( // tie knot
    THREE, new THREE.BoxGeometry(0.045, 0.05, 0.02), tieMat, 0, 1.862, 0.152,
  ));

  // Lapels: broad angled panels framing the shirt.
  for (const side of [-1, 1]) {
    const lapel = mesh(
      THREE, new THREE.BoxGeometry(0.10, 0.44, 0.02), coatDarkMat,
      0.105 * side, 1.66, 0.142,
    );
    lapel.rotation.set(-0.08, 0.30 * side, 0.20 * side);
    body.add(lapel);
  }
  // Double-breasted brass buttons: two columns of four.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      body.add(mesh(
        THREE, new THREE.SphereGeometry(0.018, 10, 8), brassMat,
        0.085 * side, 1.60 - i * 0.115, 0.168 - i * 0.006,
      ));
    }
  }
  // Pocket flaps.
  for (const side of [-1, 1]) {
    const flap = mesh(
      THREE, new THREE.BoxGeometry(0.13, 0.045, 0.018), coatDarkMat,
      0.14 * side, 1.33, 0.135,
    );
    flap.rotation.y = 0.35 * side;
    body.add(flap);
  }
  // Whistle chain sagging across the chest + the whistle itself.
  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.13, 1.78, 0.145),
    new THREE.Vector3(-0.05, 1.66, 0.185),
    new THREE.Vector3(0.05, 1.645, 0.185),
    new THREE.Vector3(0.135, 1.76, 0.14),
  ]);
  body.add(mesh(
    THREE, new THREE.TubeGeometry(chainCurve, 24, 0.005, 6), brassMat,
  ));
  const whistle = mesh(
    THREE, new THREE.CylinderGeometry(0.013, 0.016, 0.07, 8), brassMat,
    0.145, 1.70, 0.145,
  );
  whistle.rotation.z = 0.25;
  body.add(whistle);

  // Belt with a big brass buckle.
  const belt = mesh(
    THREE, new THREE.CylinderGeometry(0.252, 0.258, 0.075, 18), coatDarkMat,
    0, 1.235, 0,
  );
  belt.scale.z = 0.79;
  body.add(belt);
  body.add(mesh(
    THREE, new THREE.BoxGeometry(0.065, 0.045, 0.018), brassMat, 0, 1.235, 0.198,
  ));

  // High collar turned up BEHIND the neck only (never a hood/veil) + scarf.
  const collarBack = mesh(
    THREE,
    new THREE.CylinderGeometry(0.125, 0.165, 0.17, 14, 1, true, Math.PI * 0.72, Math.PI * 1.05),
    coatDarkMat, 0, 1.90, -0.01,
  );
  body.add(collarBack);
  const scarf = mesh(
    THREE, new THREE.TorusGeometry(0.082, 0.027, 8, 18), scarfMat,
    0, 1.885, 0.012,
  );
  scarf.rotation.x = Math.PI / 2 - 0.16;
  body.add(scarf);
  // Two scarf tails hanging down the chest, swaying independently.
  const scarfTails = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.072 * side, 1.855, 0.155);
    const tail = coatPanel(THREE, scarfMat, 0.07, 0.34, side * 2.1);
    pivot.add(tail);
    body.add(pivot);
    scarfTails.push({ pivot, side });
  }

  // --- Segmented tattered coat tails (open front, legs show) ---------------
  const coatPanels = [];
  const panelDefs = [
    // angle around waist (0 = front), width, length
    { a: -0.78, w: 0.17, l: 0.84 },  // front-right tail
    { a: 0.78, w: 0.17, l: 0.88 },   // front-left tail
    { a: -1.45, w: 0.25, l: 1.00 },  // right side
    { a: 1.45, w: 0.25, l: 1.02 },   // left side
    { a: Math.PI - 0.55, w: 0.25, l: 1.06 },
    { a: Math.PI + 0.55, w: 0.25, l: 1.04 },
    { a: Math.PI, w: 0.24, l: 1.12 }, // long back tail
  ];
  panelDefs.forEach((def, i) => {
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(def.a) * 0.225, 1.26, Math.cos(def.a) * 0.178);
    pivot.rotation.y = def.a;
    const panel = coatPanel(THREE, i % 2 ? panelDarkMat : panelMat, def.w, def.l, i * 1.37 + 0.6);
    pivot.add(panel);
    body.add(pivot);
    coatPanels.push({ pivot, a: def.a, phase: i * 0.85, flare: 0.07 + (i % 3) * 0.02 });
  });

  // --- Head: gaunt, angular, shadowed --------------------------------------
  const neck = mesh(
    THREE, new THREE.CylinderGeometry(0.048, 0.06, 0.22, 10), skinDarkMat,
    0, 1.95, 0,
  );
  body.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.99, 0); // base of skull
  body.add(headPivot);

  // Skull: narrower and less tall than a pale oval; flattened temples.
  const skull = mesh(
    THREE, new THREE.SphereGeometry(0.145, 24, 18), skinMat, 0, 0.145, -0.005,
  );
  skull.scale.set(0.84, 1.08, 0.94);
  headPivot.add(skull);
  // Cheekbones: two angled masses low on the face.
  for (const side of [-1, 1]) {
    const cheek = mesh(
      THREE, new THREE.SphereGeometry(0.046, 12, 10), skinMat,
      0.068 * side, 0.06, 0.068,
    );
    cheek.scale.set(0.62, 1.2, 0.72);
    cheek.rotation.z = 0.25 * side;
    headPivot.add(cheek);
    // Hollow below the cheekbone (dark inset).
    const hollow = mesh(
      THREE, new THREE.SphereGeometry(0.04, 10, 8), skinDarkMat,
      0.068 * side, -0.005, 0.07,
    );
    hollow.scale.set(0.6, 1.1, 0.7);
    headPivot.add(hollow);
    // Ears.
    const ear = mesh(
      THREE, new THREE.SphereGeometry(0.032, 10, 8), skinMat,
      0.118 * side, 0.115, 0,
    );
    ear.scale.set(0.35, 1.0, 0.65);
    headPivot.add(ear);
    // Grey sideburn slab in front of the ear, under the cap.
    const burn = mesh(
      THREE, new THREE.BoxGeometry(0.014, 0.11, 0.04), hairMat,
      0.112 * side, 0.13, 0.045,
    );
    burn.rotation.z = 0.08 * side;
    headPivot.add(burn);
  }
  // Brow ridge: heavy bar shadowing the eyes.
  const brow = mesh(
    THREE, new THREE.BoxGeometry(0.17, 0.04, 0.055), skinDarkMat, 0, 0.185, 0.105,
  );
  brow.rotation.x = 0.18;
  headPivot.add(brow);
  // Nose: long straight ridge dropping from the brow.
  const nose = mesh(
    THREE, new THREE.CylinderGeometry(0.012, 0.026, 0.11, 8), skinMat,
    0, 0.095, 0.135,
  );
  nose.rotation.x = 0.22;
  headPivot.add(nose);
  headPivot.add(mesh( // nose tip / nostril shadow
    THREE, new THREE.SphereGeometry(0.018, 10, 8), skinDarkMat, 0, 0.048, 0.14,
  ));
  // Sunken sockets + faint glowing eyes (glow follows the lamp colour).
  const glowTex = makeGlowTexture(THREE);
  const eyeGlowMats = [];
  for (const side of [-1, 1]) {
    const socket = mesh(
      THREE, new THREE.SphereGeometry(0.034, 12, 10), socketMat,
      0.052 * side, 0.148, 0.108,
    );
    socket.scale.set(1, 1.25, 0.55);
    socket.castShadow = false;
    headPivot.add(socket);
    const eye = mesh(
      THREE, new THREE.SphereGeometry(0.0135, 10, 8), eyeMat,
      0.052 * side, 0.148, 0.126,
    );
    eye.castShadow = false;
    headPivot.add(eye);
    const gm = new THREE.SpriteMaterial({
      color: AMBER, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    if (glowTex) gm.map = glowTex;
    const gs = new THREE.Sprite(gm);
    gs.scale.set(0.09, 0.09, 1);
    gs.position.set(0.052 * side, 0.148, 0.135);
    headPivot.add(gs);
    eyeGlowMats.push(gm);
  }
  // Hinged jaw: tapered, pointed chin, mouth slit + teeth inside.
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.045, -0.01);
  headPivot.add(jawPivot);
  const jaw = mesh(
    THREE, new THREE.CylinderGeometry(0.088, 0.045, 0.15, 12), skinMat,
    0, -0.065, 0.035,
  );
  jaw.scale.z = 0.92;
  jawPivot.add(jaw);
  const chin = mesh(
    THREE, new THREE.ConeGeometry(0.04, 0.09, 10), skinMat, 0, -0.155, 0.055,
  );
  chin.rotation.x = Math.PI + 0.25;
  jawPivot.add(chin);
  const mouth = mesh(
    THREE, new THREE.BoxGeometry(0.085, 0.016, 0.03), mouthMat, 0, -0.028, 0.105,
  );
  mouth.castShadow = false;
  jawPivot.add(mouth);
  for (let i = 0; i < 5; i++) { // uneven teeth, seen when the jaw drops
    jawPivot.add(mesh(
      THREE, new THREE.BoxGeometry(0.011, 0.02 + (i % 2) * 0.008, 0.008),
      teethMat, -0.03 + i * 0.015, -0.03, 0.092,
    ));
  }

  // --- Peaked station-master cap -------------------------------------------
  // Tall crown, wide flat top overhanging, maroon band, LONG polished peak.
  // This silhouette must read "railway official" from every angle.
  const cap = new THREE.Group();
  cap.position.set(0, 0.255, 0.008);
  cap.rotation.x = 0.07; // pulled low over the brow
  headPivot.add(cap);

  const crown = mesh(
    THREE, new THREE.CylinderGeometry(0.168, 0.138, 0.115, 20), capMat,
    0, 0.055, 0,
  );
  crown.scale.z = 1.05;
  cap.add(crown);
  const capTop = mesh( // wide flat top disc, slight dome
    THREE, new THREE.SphereGeometry(0.172, 20, 10), capMat, 0, 0.105, 0,
  );
  capTop.scale.set(1, 0.22, 1.05);
  cap.add(capTop);
  const capBand = mesh( // maroon band — the uniform tell
    THREE, new THREE.CylinderGeometry(0.142, 0.146, 0.055, 20), maroonMat,
    0, -0.012, 0,
  );
  capBand.scale.z = 1.05;
  cap.add(capBand);
  // Long peak jutting well forward over the eyes.
  const peak = mesh(
    THREE,
    new THREE.CylinderGeometry(0.145, 0.145, 0.013, 20, 1, false, -Math.PI / 2, Math.PI),
    peakMat, 0, -0.038, 0.085,
  );
  peak.scale.set(1, 1, 1.45);
  peak.rotation.x = 0.13;
  cap.add(peak);
  // Brass badge with side wings on the band.
  const badge = mesh(
    THREE, new THREE.CylinderGeometry(0.026, 0.026, 0.01, 14), brassMat,
    0, -0.005, 0.148,
  );
  badge.rotation.x = Math.PI / 2;
  cap.add(badge);
  for (const side of [-1, 1]) {
    const wing = mesh(
      THREE, new THREE.BoxGeometry(0.055, 0.014, 0.008), brassMat,
      0.052 * side, -0.005, 0.138,
    );
    wing.rotation.y = -0.45 * side;
    wing.rotation.z = 0.18 * side;
    cap.add(wing);
    // Chin-strap buttons at the sides.
    cap.add(mesh(
      THREE, new THREE.SphereGeometry(0.013, 8, 8), brassMat,
      0.143 * side, -0.03, 0.03,
    ));
  }
  // Chin strap arc under the jaw line of the cap.
  const strap = mesh(
    THREE, new THREE.TorusGeometry(0.135, 0.006, 6, 20, Math.PI), peakMat,
    0, -0.035, 0.02,
  );
  strap.rotation.set(0, 0, Math.PI);
  strap.scale.set(1, 0.55, 1);
  cap.add(strap);

  // --- Arms ------------------------------------------------------------------
  // Two-joint elongated fingers; curl driven by aggression / scare.
  const fingerJoints = [];
  function makeHand(parent, y, scale = 1) {
    const hand = new THREE.Group();
    hand.position.y = y;
    parent.add(hand);
    const palm = mesh(
      THREE, new THREE.BoxGeometry(0.064 * scale, 0.125 * scale, 0.027 * scale),
      skinMat, 0, -0.055 * scale, 0,
    );
    palm.rotation.x = 0.08;
    hand.add(palm);
    const spreads = [-0.030, -0.010, 0.010, 0.030];
    const lengths = [0.105, 0.125, 0.115, 0.09];
    spreads.forEach((fx, i) => {
      const base = new THREE.Group();
      base.position.set(fx * scale, -0.115 * scale, 0.004);
      base.rotation.z = fx * 2.4;
      hand.add(base);
      const seg1 = mesh(
        THREE,
        new THREE.CylinderGeometry(0.0095 * scale, 0.0075 * scale, lengths[i] * scale, 6),
        skinMat, 0, -lengths[i] * scale / 2, 0,
      );
      base.add(seg1);
      const knuckle = new THREE.Group();
      knuckle.position.y = -lengths[i] * scale;
      base.add(knuckle);
      const seg2Len = lengths[i] * 0.8 * scale;
      knuckle.add(mesh(
        THREE,
        new THREE.CylinderGeometry(0.007 * scale, 0.004 * scale, seg2Len, 6),
        skinDarkMat, 0, -seg2Len / 2, 0,
      ));
      fingerJoints.push({ base, knuckle, i });
    });
    // Thumb, angled in from the side.
    const thumb = new THREE.Group();
    thumb.position.set(-0.042 * scale, -0.05 * scale, 0.012);
    thumb.rotation.z = 0.55;
    hand.add(thumb);
    thumb.add(mesh(
      THREE,
      new THREE.CylinderGeometry(0.010 * scale, 0.006 * scale, 0.11 * scale, 6),
      skinMat, 0, -0.055 * scale, 0,
    ));
    fingerJoints.push({ base: thumb, knuckle: null, i: 4 });
    return hand;
  }

  function makeArm(side, upperLen, foreLen) {
    const arm = limb(THREE, coatMat, 0.068, 0.052, upperLen, 12);
    arm.position.set(0.275 * side, 1.815, 0);
    body.add(arm);
    const fore = limb(THREE, coatMat, 0.05, 0.042, foreLen, 12);
    fore.position.y = -upperLen;
    arm.add(fore);
    // Cuff: maroon band + brass buttons — uniform sleeve.
    const cuff = mesh(
      THREE, new THREE.CylinderGeometry(0.052, 0.056, 0.075, 12), maroonMat,
      0, -foreLen + 0.045, 0,
    );
    fore.add(cuff);
    for (let i = 0; i < 2; i++) {
      fore.add(mesh(
        THREE, new THREE.SphereGeometry(0.011, 8, 8), brassMat,
        0, -foreLen + 0.03 + i * 0.035, 0.052,
      ));
    }
    return { arm, fore };
  }

  // Left arm (+X): unnaturally long, hangs to mid-shin.
  const { arm: armL, fore: foreL } = makeArm(1, 0.58, 0.58);
  makeHand(foreL, -0.58, 1.08);
  // Right arm (-X): bent, carrying the lamp; fingers curled on the chain.
  const { arm: armR, fore: foreR } = makeArm(-1, 0.52, 0.47);
  const handR = makeHand(foreR, -0.47, 0.95);
  handR.rotation.x = 1.15;

  // --- Signal lamp -----------------------------------------------------------
  const lampPivot = new THREE.Group();
  lampPivot.position.set(0, -0.55, 0.02);
  foreR.add(lampPivot);

  for (let i = 0; i < 3; i++) {
    const link = mesh(
      THREE, new THREE.TorusGeometry(0.02, 0.005, 6, 12), ironMat,
      0, -0.032 - i * 0.042, 0,
    );
    link.rotation.y = i * (Math.PI / 2);
    lampPivot.add(link);
  }

  const lamp = new THREE.Group();
  lamp.position.y = -0.155;
  lampPivot.add(lamp);

  const handle = mesh(
    THREE, new THREE.TorusGeometry(0.058, 0.007, 6, 16, Math.PI), ironMat,
    0, 0.015, 0,
  );
  lamp.add(handle);
  lamp.add(mesh( // brass chimney cone
    THREE, new THREE.CylinderGeometry(0.03, 0.082, 0.075, 14), brassMat,
    0, -0.02, 0,
  ));
  lamp.add(mesh( // base tray / oil tank
    THREE, new THREE.CylinderGeometry(0.085, 0.066, 0.05, 14), brassMat,
    0, -0.262, 0,
  ));
  const wireGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.195, 5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    lamp.add(mesh(
      THREE, wireGeo, ironMat,
      Math.cos(a) * 0.072, -0.152, Math.sin(a) * 0.072,
    ));
  }
  for (const ry of [-0.06, -0.242]) {
    const ring = mesh(
      THREE, new THREE.TorusGeometry(0.072, 0.005, 6, 20), ironMat, 0, ry, 0,
    );
    ring.rotation.x = Math.PI / 2;
    lamp.add(ring);
  }
  const glass = mesh(
    THREE, new THREE.CylinderGeometry(0.056, 0.062, 0.175, 14, 1, true),
    lampGlassMat, 0, -0.152, 0,
  );
  glass.castShadow = false;
  lamp.add(glass);
  const core = mesh(
    THREE, new THREE.SphereGeometry(0.036, 14, 12), lampCoreMat, 0, -0.157, 0,
  );
  core.scale.y = 1.45;
  core.castShadow = false;
  lamp.add(core);
  // Front signal lens: a coloured disc facing +Z, reads at distance.
  const lens = mesh(
    THREE, new THREE.CylinderGeometry(0.042, 0.042, 0.012, 16), lampCoreMat,
    0, -0.152, 0.068,
  );
  lens.rotation.x = Math.PI / 2;
  lens.castShadow = false;
  lamp.add(lens);
  const lensRim = mesh(
    THREE, new THREE.TorusGeometry(0.046, 0.007, 6, 18), brassMat,
    0, -0.152, 0.072,
  );
  lamp.add(lensRim);

  const lampLight = new THREE.PointLight(AMBER, 12, 9, 1.8);
  lampLight.position.y = -0.157;
  lamp.add(lampLight);

  const glowMat = new THREE.SpriteMaterial({
    color: AMBER, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  if (glowTex) glowMat.map = glowTex;
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(0.85, 0.85, 1);
  glow.position.y = -0.157;
  lamp.add(glow);

  group.userData.lampLight = lampLight;

  // --- Animation state -------------------------------------------------------
  let aggression = 0;
  let aggressionSmooth = 0;
  let walkPhase = 0;
  let scareTimer = 0;
  let twitchCooldown = 2.5;
  let twitchTimer = 0;
  let twitchDir = 1;
  let twitchAxis = 0;

  function setLampColor(hex) {
    const c = new THREE.Color(hex);
    lampLight.color.copy(c);
    lampCoreMat.color.copy(c);
    lampCoreMat.emissive.copy(c);
    lampGlassMat.color.copy(c);
    lampGlassMat.emissive.copy(c);
    glowMat.color.copy(c);
    // The eyes burn with the lamp's colour, faintly.
    eyeMat.emissive.copy(c);
    for (const gm of eyeGlowMats) gm.color.copy(c);
  }

  function setAggression(level01) {
    aggression = clamp01(level01 || 0);
  }

  // Jumpscare close-up: head snaps sideways, jaw drops, lamp thrust up,
  // long arm claws toward the camera. Held/decayed by update() for ~1 s.
  function scarePose() {
    scareTimer = 1.0;
    headPivot.rotation.set(0.20, 0.26, 0.42);
    jawPivot.rotation.x = 0.55;
    armR.rotation.set(-1.30, 0, -0.10);
    foreR.rotation.set(-0.12, 0, 0);
    armL.rotation.set(-1.05, 0, 0.45);
    foreL.rotation.set(-0.35, 0, 0);
    lampPivot.rotation.set(0.87, 0, 0.12);
    body.rotation.x = 0.22;
  }

  function update(dt, t, speed01) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const speed = clamp01(speed01 || 0);
    const agg = aggressionSmooth +=
      (aggression - aggressionSmooth) * (1 - Math.exp(-dt * 2.2));

    if (scareTimer > 0) scareTimer = Math.max(0, scareTimer - dt);
    const scare = scareTimer > 0.35 ? 1 : scareTimer / 0.35;

    walkPhase += dt * speed * 5.2;
    const ph = walkPhase;
    const stride = Math.sin(ph);
    const stride2 = Math.sin(ph * 2);

    const breath = Math.sin(t * 0.85) * 0.5 + Math.sin(t * 0.53 + 1.7) * 0.5;

    const shakeAmt = agg > 0.7 ? (agg - 0.7) / 0.3 : 0;
    const shakeX = shakeAmt * 0.006 * Math.sin(t * 47.0);
    const shakeZ = shakeAmt * 0.006 * Math.sin(t * 39.0 + 1.3);

    // Body: dragging glide — low bob, slow hover-sink when still, stoop that
    // deepens into a chase lean, scare lurch.
    body.position.y =
      Math.abs(Math.cos(ph)) * 0.045 * speed +
      Math.sin(t * 0.9) * 0.012 * (1 - speed) +
      breath * 0.005 * (1 - speed) -
      agg * 0.05;
    body.position.x = shakeX;
    body.rotation.z =
      stride * 0.05 * speed + breath * 0.008 * (1 - speed) + shakeZ;
    body.rotation.y = -stride * 0.08 * speed;
    body.rotation.x = lerp(
      0.045 + agg * 0.20 + Math.abs(stride2) * 0.014 * speed, // stoop -> lean
      0.22, scare,
    );

    // Coat tails: each panel lags the stride with its own phase; back tail
    // streams behind at speed; idle panels breathe in the platform draft.
    for (const p of coatPanels) {
      const backness = Math.max(0, -Math.cos(p.a)); // 1 at the back
      p.pivot.rotation.x = p.flare +
        Math.sin(ph - 0.9 - p.phase * 0.35) * 0.085 * speed +
        backness * speed * 0.16 +
        Math.sin(t * 0.6 + p.phase) * 0.016 * (1 - speed * 0.5) +
        scare * 0.12;
      p.pivot.rotation.z =
        Math.cos(ph - 0.7 - p.phase * 0.3) * 0.05 * speed +
        Math.sin(t * 0.43 + p.phase * 1.3) * 0.012;
    }
    // Scarf tails flutter against the chest.
    for (const s of scarfTails) {
      s.pivot.rotation.x = 0.06 +
        Math.sin(ph - 0.6 + s.side) * 0.10 * speed +
        Math.sin(t * 1.4 + s.side * 2.0) * 0.05 * (1 - speed) +
        scare * 0.3;
      s.pivot.rotation.z = s.side * 0.08 +
        Math.sin(t * 1.1 + s.side) * 0.04;
    }

    // Legs drag: shorter swing, shin lags, boot toe scrapes.
    legL.hip.rotation.x = stride * 0.38 * speed;
    legR.hip.rotation.x = -stride * 0.38 * speed;
    legL.shin.rotation.x = Math.max(0, -Math.cos(ph)) * 0.5 * speed + agg * 0.06;
    legR.shin.rotation.x = Math.max(0, Math.cos(ph)) * 0.5 * speed + agg * 0.06;
    legL.boot.rotation.x = -0.12 * speed + Math.sin(ph) * 0.1 * speed;
    legR.boot.rotation.x = -0.12 * speed - Math.sin(ph) * 0.1 * speed;

    // Left arm: hangs too low, swings against its leg; in a chase it rises
    // and reaches for you; in the scare it claws at the camera.
    armL.rotation.x = lerp(
      -stride * 0.28 * speed - agg * agg * 0.95 - agg * 0.10, -1.05, scare,
    );
    armL.rotation.z = lerp(0.13 + agg * 0.16, 0.45, scare);
    foreL.rotation.x = lerp(
      -0.10 - Math.max(0, -stride) * 0.20 * speed - agg * 0.30, -0.35, scare,
    );

    // Right arm carries the lamp forward, raised higher as he hunts.
    armR.rotation.x = lerp(
      -0.50 + stride * 0.10 * speed - agg * 0.30, -1.30, scare,
    );
    armR.rotation.z = lerp(-0.17 - agg * 0.05, -0.10, scare);
    foreR.rotation.x = lerp(-0.60 + agg * 0.12, -0.12, scare);

    // Fingers: loose curl at rest, clawing open then gripping in chase/scare.
    const curl = 0.25 + agg * 0.55 + scare * 0.5;
    for (const f of fingerJoints) {
      const wob = Math.sin(t * 2.1 + f.i * 1.3) * 0.05 * (1 - speed);
      f.base.rotation.x = -(curl * 0.55 + wob);
      if (f.knuckle) f.knuckle.rotation.x = -(curl * 0.75 + wob);
    }

    // Lamp pendulum, hang-compensated against the forearm pitch.
    const hangComp = -(armR.rotation.x + foreR.rotation.x);
    lampPivot.rotation.x = hangComp + lerp(
      Math.sin(ph - 0.8) * 0.44 * speed +
        Math.sin(t * 1.25) * 0.05 * (1 - speed) -
        agg * 0.12,
      -0.55, scare,
    );
    lampPivot.rotation.z = lerp(
      Math.cos(ph - 0.6) * 0.17 * speed +
        Math.sin(t * 0.9 + 0.8) * 0.035 * (1 - speed),
      0.12, scare,
    );

    // Head: stooped stare, tilt deepening with aggression, idle twitches.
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
      const k = Math.sin((1 - twitchTimer / 0.22) * Math.PI);
      if (twitchAxis === 0) twitchYaw = k * 0.38 * twitchDir;
      else twitchTilt = k * 0.30 * twitchDir;
    }
    const headTilt = 0.05 + agg * 0.33 + shakeAmt * 0.03 * Math.sin(t * 31);
    headPivot.rotation.z = lerp(
      headTilt + twitchTilt + Math.sin(t * 0.37) * 0.03 * (1 - speed),
      0.42, scare,
    );
    headPivot.rotation.x = lerp(
      0.12 + agg * 0.26 + breath * 0.015 + stride2 * 0.02 * speed,
      0.20, scare,
    );
    headPivot.rotation.y = lerp(
      Math.sin(t * 0.21) * 0.16 * (1 - speed) + stride * 0.05 * speed + twitchYaw,
      0.26, scare,
    );
    // Jaw hangs a little open as he hunts; drops wide for the scare. A slow
    // chewing motion while stalking sells that something is wrong in there.
    jawPivot.rotation.x = lerp(
      0.008 + agg * 0.20 +
        (agg > 0.35 && agg < 0.85 ? Math.max(0, Math.sin(t * 1.7)) * 0.06 : 0),
      0.55, scare,
    );
    // Eyes flare with aggression.
    eyeMat.emissiveIntensity = 1.3 + agg * 2.2 + scare * 2.0;
    for (const gm of eyeGlowMats) gm.opacity = 0.22 + agg * 0.4 + scare * 0.35;

    // Lamp light: steady burn, guttering at high aggression, scare flare.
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

  update(0.016, 0, 0); // settle into the standing pose for frame one

  return { group, setLampColor, setAggression, update, scarePose };
}
