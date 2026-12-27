// entity.js — The Signalman (v2.0 redesign: "mostly darkness")
// 3:17 — The Last Local
//
// v1.1 read as a cartoon nutcracker: bright uniform details, a visible
// gaunt face, glowing eyes. v2.0 replaces the approach entirely — he is
// near-silhouette. A tall (~2.58 m), elongated figure made of darkness:
// a tattered coat that runs to the ground and merges with the fog, sloped
// asymmetric shoulders, arms far too long ending in over-long fingers, and
// a peaked cap whose brim throws the whole face into a void. There are NO
// facial features to read: a shadow shell under the brim guarantees the
// face stays black even in torchlight. The only tells are the signal lamp
// (dim, guttering — it reveals fragments: a hand, a coat edge, never the
// whole man), a faint cold fresnel rim so the silhouette separates from
// the fog, and — only at close range — two pinprick eye glints.
//
// Behaviour is part of the design:
//   - Observed at distance (stalk): statue stillness. Breathing and coat
//     sway almost stop; only his head tilt creeps, slowly, while you stare.
//   - Unobserved: stop-motion head snaps, twitches, normal sway. (Main.js
//     also repositions him while unobserved — see ghostReposition there.)
//   - Chase: forward lean, clawing reach, jaw slackening, lamp guttering.
//   - Caught (scarePose): the shadow shell falls away for a blink and the
//     face is wrong — elongated jaw dropped, a tall mouth-void, eye glints
//     flaring — then black. Respects the reduced-flashing setting.
//
// Presence effects (driven by setContext from main.js, once per frame):
// a heartbeat-synced vignette closing in, a subtle FOV pulse, and — at
// high dread only — a sub-pixel canvas distortion. All scale with
// proximity AND with looking at him. They decay on their own if context
// stops arriving (pause / game over / title), so nothing can get stuck.
//
// Interface (back-compatible with v1.1, driven by main.js):
//   { group, setLampColor(hex), setAggression(0..1), update(dt, t, speed01),
//     scarePose(reducedFlashing?) }  and group.userData.lampLight.
// New in v2.0:
//   setContext({ camera, playerPos, state, active, hiding, visible,
//                reducedFlashing })
//   getPresence() -> { dread, proximity, looking01, observed, distance,
//                      state, active, hiding }
// Group origin at the feet (y = 0 ground), faces +Z. No external assets.

const AMBER = 0xffa63d;
const BASE_FOV = 72; // matches main.js camera; restored when dread is gone

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smoothstep = (a, b, v) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

// ---------------------------------------------------------------------------
// Small canvas textures (guarded so the module also loads headlessly)
// ---------------------------------------------------------------------------

function makeGlowTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.30)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.07)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft black radial falloff — the darkness halo that eats his edges.
function makeDarkTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// Vertical alpha gradient for the face shadow shell: solid black under the
// brim, thinning toward the jaw so the chin can emerge at close range.
function makeShadowAlpha(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#e8e8e8');
  grad.addColorStop(0.85, '#7a7a7a');
  grad.addColorStop(1, '#2e2e2e');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------------------
// Materials: near-black standard materials with a faint cold fresnel rim.
// The rim is what lets a black figure read against black fog — silhouette
// only, interior stays void. Torchlight still catches fragments because
// the base colours are very dark, not pure black.
// ---------------------------------------------------------------------------

function rimMaterial(THREE, opts, rimStrength, rimColor = 0x71879c, physical = false) {
  // Cloth/skin use Lambert: MeshStandardMaterial's GGX sheen turned the
  // near-black coat pale beige under the player's torch at close range.
  // Lambert has no specular term, so darkness stays darkness; only the
  // lamp metal (physical=true) is allowed to glint.
  const { roughness, metalness, ...lambertOpts } = opts;
  const mat = physical
    ? new THREE.MeshStandardMaterial({ envMapIntensity: 0.25, ...opts })
    : new THREE.MeshLambertMaterial(lambertOpts);
  mat.userData.rim = {
    uRimStrength: { value: rimStrength },
    uRimColor: { value: new THREE.Color(rimColor) },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimStrength = mat.userData.rim.uRimStrength;
    shader.uniforms.uRimColor = mat.userData.rim.uRimColor;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uRimStrength;\nuniform vec3 uRimColor;',
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 ghostViewDir = normalize( vViewPosition );
          float ghostFresnel = pow( 1.0 - saturate( dot( normal, ghostViewDir ) ), 3.0 );
          outgoingLight += uRimColor * ghostFresnel * uRimStrength;
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'signalman-rim';
  return mat;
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

// Tattered coat panel: narrow trapezoid strip with a jagged pointed hem,
// hanging down -Y from its top edge (the pivot). Longer and narrower than
// v1.1 — strips of darkness, not a skirt.
function coatPanel(THREE, mat, width, length, seed) {
  const s = new THREE.Shape();
  const hw = width / 2;
  s.moveTo(-hw * 0.8, 0);
  s.lineTo(hw * 0.8, 0);
  s.lineTo(hw, -length * 0.8);
  const teeth = 4;
  for (let i = 0; i <= teeth; i++) {
    const x = hw - (i / teeth) * width;
    const dip = (i % 2 === 0)
      ? length * (0.95 + 0.05 * Math.abs(Math.sin(seed + i * 1.7)))
      : length * (0.82 + 0.06 * Math.abs(Math.cos(seed + i * 2.3)));
    s.lineTo(x, -dip);
  }
  s.lineTo(-hw, -length * 0.8);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false });
  geo.translate(0, 0, -0.007);
  return mesh(THREE, geo, mat);
}

// ---------------------------------------------------------------------------
// The Signalman
// ---------------------------------------------------------------------------

export function createSignalman(THREE) {
  const group = new THREE.Group();
  group.name = 'Signalman';

  // --- Materials: everything is darkness, graded only by rim strength -----
  const coatMat = rimMaterial(THREE, {
    color: 0x060809, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide,
  }, 0.30);
  const coatDeepMat = rimMaterial(THREE, {
    color: 0x07090b, roughness: 0.98, metalness: 0.0, side: THREE.DoubleSide,
  }, 0.20);
  const panelMat = rimMaterial(THREE, {
    color: 0x080b0d, roughness: 0.97, metalness: 0.0, side: THREE.DoubleSide,
  }, 0.18);
  const panelDeepMat = rimMaterial(THREE, {
    color: 0x080a0c, roughness: 0.98, metalness: 0.0, side: THREE.DoubleSide,
  }, 0.24);
  const capMat = rimMaterial(THREE, {
    color: 0x080a0c, roughness: 0.94, metalness: 0.02,
  }, 0.26);
  const capBandMat = rimMaterial(THREE, { // maroon, but drowned in black
    color: 0x100708, roughness: 0.95, metalness: 0.0,
  }, 0.06, 0x6b4a52);
  // Skin exists only as a slightly warmer darkness — hands and jaw catch
  // the lamp; the face itself is covered by the shadow shell.
  const skinMat = rimMaterial(THREE, {
    color: 0x16120e, roughness: 0.92, metalness: 0.0,
  }, 0.22, 0x77685a);
  const headMat = rimMaterial(THREE, {
    color: 0x0d0b09, roughness: 0.95, metalness: 0.0,
  }, 0.28, 0x6d6257);
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x000000 }); // mouth / sockets
  const teethMat = new THREE.MeshStandardMaterial({
    color: 0x3d382e, roughness: 0.85, metalness: 0.0, // dull, never white
  });
  const glintMat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: AMBER, emissiveIntensity: 0,
    roughness: 0.4, metalness: 0.0,
  });
  const ironMat = rimMaterial(THREE, {
    color: 0x14161a, roughness: 0.6, metalness: 0.55,
  }, 0.18, 0x5d7186, true);
  const brassDarkMat = rimMaterial(THREE, { // tarnished to near-black
    color: 0x241c12, roughness: 0.5, metalness: 0.6,
  }, 0.20, 0x8a7648, true);
  const lampCoreMat = new THREE.MeshStandardMaterial({
    color: AMBER, emissive: AMBER, emissiveIntensity: 2.2,
    roughness: 0.4, metalness: 0.0,
  });
  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: AMBER, emissive: AMBER, emissiveIntensity: 0.6,
    transparent: true, opacity: 0.28, roughness: 0.15,
    metalness: 0.0, depthWrite: false,
  });

  const glowTex = makeGlowTexture(THREE);
  const darkTex = makeDarkTexture(THREE);

  // --- Body root (bob / sway / shake applied here) -------------------------
  const body = new THREE.Group();
  group.add(body);

  // --- Inner shroud: a dark column to the ground, vertices roughened so --
  // --- it never reads as a clean cone. No legs, no boots: he glides. -----
  {
    const geo = new THREE.CylinderGeometry(0.205, 0.335, 1.62, 22, 6, true);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ang = Math.atan2(x, z);
      const wobble = 1
        + Math.sin(ang * 5 + y * 2.1) * 0.045
        + Math.sin(ang * 9 - y * 3.7) * 0.03;
      pos.setX(i, x * wobble);
      pos.setZ(i, z * wobble * 0.8);
      // Hem unevenness: the bottom edge drags at different heights.
      if (y < -0.75) pos.setY(i, y + Math.abs(Math.sin(ang * 7 + 1.3)) * 0.09);
    }
    geo.computeVertexNormals();
    const shroud = mesh(THREE, geo, coatDeepMat, 0, 0.79, 0);
    body.add(shroud);
  }

  // --- Torso: long, narrow, hunched. A man's coat, stretched wrong. -------
  const torso = mesh(
    THREE, new THREE.CylinderGeometry(0.175, 0.225, 0.78, 18), coatMat,
    0, 1.68, 0,
  );
  torso.scale.z = 0.74;
  body.add(torso);
  const chest = mesh(
    THREE, new THREE.SphereGeometry(0.185, 18, 14), coatMat, 0, 1.94, 0.015,
  );
  chest.scale.set(1.12, 0.86, 0.68);
  body.add(chest);
  // Sloped, asymmetric shoulders — left sits higher, both fall away.
  const shoulderBar = mesh(
    THREE, new THREE.SphereGeometry(0.155, 16, 12), coatMat, 0, 2.045, 0,
  );
  shoulderBar.scale.set(1.92, 0.5, 0.8);
  shoulderBar.rotation.z = 0.045;
  body.add(shoulderBar);
  for (const side of [-1, 1]) {
    const capS = mesh(
      THREE, new THREE.SphereGeometry(0.082, 12, 10), coatMat,
      0.275 * side, side > 0 ? 2.015 : 1.985, 0,
    );
    capS.scale.set(0.85, 1.15, 0.9);
    body.add(capS);
  }
  // Coat front: only a darker seam. No shirt,
  // no tie, no chain, no epaulettes — nothing bright enough to be funny.
  const seam = mesh(
    THREE, new THREE.BoxGeometry(0.016, 0.72, 0.012), coatDeepMat,
    0.012, 1.72, 0.138,
  );
  seam.rotation.x = -0.05;
  body.add(seam);
  // Waist band: a dark break in the column so he reads as a coated man,
  // not a robe. No buckle — nothing bright.
  const waistBand = mesh(
    THREE, new THREE.CylinderGeometry(0.228, 0.236, 0.05, 18), coatMat,
    0, 1.45, 0,
  );
  waistBand.scale.z = 0.76;
  body.add(waistBand);
  // High collar rising behind/around the neck, swallowing the jaw line.
  const collar = mesh(
    THREE,
    new THREE.CylinderGeometry(0.115, 0.17, 0.18, 16, 1, true, Math.PI * 0.55, Math.PI * 1.35),
    coatDeepMat, 0, 2.06, -0.012,
  );
  body.add(collar);

  // --- Tattered coat strips over the shroud, hems dragging at the floor --
  const coatPanels = [];
  const panelCount = 14;
  for (let i = 0; i < panelCount; i++) {
    const a = (i / panelCount) * Math.PI * 2 + (i % 2) * 0.11;
    const backness = Math.max(0, -Math.cos(a));
    const length = 1.3 + backness * 0.2 + ((i * 37) % 5) * 0.045;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * 0.215, 1.42, Math.cos(a) * 0.172);
    pivot.rotation.y = a;
    const panel = coatPanel(
      THREE, i % 2 ? panelDeepMat : panelMat, 0.15 + (i % 3) * 0.03, length, i * 1.37 + 0.6,
    );
    pivot.add(panel);
    body.add(pivot);
    coatPanels.push({ pivot, a, phase: i * 0.85, flare: 0.05 + (i % 3) * 0.018 });
  }

  // --- Darkness halo: soft black sprites that eat his outline -------------
  const haloSprites = [];
  if (darkTex) {
    const defs = [
      { y: 0.42, s: 2.5, o: 0.26 },  // base pool — hem dissolves into floor
      { y: 1.35, s: 2.1, o: 0.15 },  // torso shroud
      { y: 2.18, s: 1.15, o: 0.16 }, // head/cap gloom
    ];
    for (const d of defs) {
      const m = new THREE.SpriteMaterial({
        map: darkTex, transparent: true, opacity: d.o, depthWrite: false,
      });
      const sp = new THREE.Sprite(m);
      sp.scale.set(d.s, d.s, 1);
      sp.position.y = d.y;
      sp.renderOrder = 4;
      body.add(sp);
      haloSprites.push({ mat: m, base: d.o });
    }
  }

  // --- Head: elongated, featureless, buried under the brim ----------------
  const neck = mesh(
    THREE, new THREE.CylinderGeometry(0.042, 0.058, 0.3, 10), headMat,
    0, 2.13, 0,
  );
  body.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2.2, 0); // base of skull; head is counter-stabilised
  body.add(headPivot);

  // Skull: too narrow, too tall. No nose, no cheeks, no ears, no brow.
  const skull = mesh(
    THREE, new THREE.SphereGeometry(0.13, 24, 18), headMat, 0, 0.16, -0.005,
  );
  skull.scale.set(0.8, 1.38, 0.86);
  headPivot.add(skull);
  // Jaw: a long tapered wedge hanging below the skull, slack at rest.
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.02, -0.01);
  headPivot.add(jawPivot);
  const jaw = mesh(
    THREE, new THREE.CylinderGeometry(0.072, 0.03, 0.24, 12), headMat,
    0, -0.1, 0.028,
  );
  jaw.scale.z = 0.9;
  jawPivot.add(jaw);
  const chin = mesh(
    THREE, new THREE.ConeGeometry(0.032, 0.12, 10), headMat, 0, -0.26, 0.045,
  );
  chin.rotation.x = Math.PI + 0.18;
  jawPivot.add(chin);

  // Mouth-void: a black ellipse that is a hairline slit at rest and opens
  // into a tall oval only when he is close / hunting / catching you.
  const mouth = mesh(
    THREE, new THREE.SphereGeometry(0.045, 16, 12), voidMat, 0, -0.035, 0.1,
  );
  mouth.scale.set(0.72, 0.08, 0.4);
  mouth.castShadow = false;
  headPivot.add(mouth); // cavity stays in the skull; the jaw drops away
  // Dull tooth slivers inside the void — scaled in only for the scare.
  const teeth = new THREE.Group();
  teeth.position.set(0, 0.0, 0.108);
  teeth.scale.set(1, 0.001, 1);
  for (let i = 0; i < 6; i++) {
    const tooth = mesh(
      THREE, new THREE.ConeGeometry(0.006, 0.035 + (i % 3) * 0.012, 5),
      teethMat, -0.026 + i * 0.0105, -0.018, 0,
    );
    tooth.rotation.x = Math.PI; // points down
    tooth.castShadow = false;
    teeth.add(tooth);
  }
  headPivot.add(teeth);

  // Eye sockets (void) + pinprick glints. Glint intensity is driven by
  // proximity in update(): invisible at distance, faint when close.
  const eyeGlowMats = [];
  for (const side of [-1, 1]) {
    const socket = mesh(
      THREE, new THREE.SphereGeometry(0.03, 12, 10), voidMat,
      0.044 * side, 0.175, 0.088,
    );
    socket.scale.set(0.9, 1.35, 0.5);
    socket.castShadow = false;
    headPivot.add(socket);
    const glint = mesh(
      THREE, new THREE.SphereGeometry(0.0062, 8, 8), glintMat,
      0.044 * side, 0.172, 0.102,
    );
    glint.castShadow = false;
    headPivot.add(glint);
    const gm = new THREE.SpriteMaterial({
      color: AMBER, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    if (glowTex) gm.map = glowTex;
    const gs = new THREE.Sprite(gm);
    gs.scale.set(0.045, 0.045, 1);
    gs.position.set(0.044 * side, 0.172, 0.108);
    gs.renderOrder = 6;
    headPivot.add(gs);
    eyeGlowMats.push(gm);
  }

  // Shadow shell: a curved black veil of pure shadow across the face.
  // MeshBasicMaterial ignores torchlight, so the face can never be lit
  // into features. It thins only for the scare reveal.
  const shadowAlpha = makeShadowAlpha(THREE);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.97,
    side: THREE.DoubleSide, depthWrite: false,
  });
  if (shadowAlpha) shadowMat.alphaMap = shadowAlpha;
  const shadowShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.112, 0.09, 0.42, 18, 1, true, -1.25, 2.5),
    shadowMat,
  );
  shadowShell.position.set(0, 0.1, 0.012);
  shadowShell.scale.z = 0.92;
  shadowShell.renderOrder = 5;
  headPivot.add(shadowShell);

  // --- Peaked cap: silhouette only. Wide low brim, drowned band, no badge.
  const cap = new THREE.Group();
  cap.position.set(0, 0.29, 0.01);
  cap.rotation.x = 0.10; // pulled low, brim over the eyes
  headPivot.add(cap);
  const crown = mesh(
    THREE, new THREE.CylinderGeometry(0.17, 0.134, 0.06, 20), capMat,
    0, 0.028, 0,
  );
  crown.scale.z = 1.06;
  cap.add(crown);
  const capTop = mesh(
    THREE, new THREE.SphereGeometry(0.172, 20, 10), capMat, 0, 0.055, 0,
  );
  capTop.scale.set(1, 0.16, 1.06);
  cap.add(capTop);
  const capBand = mesh(
    THREE, new THREE.CylinderGeometry(0.131, 0.135, 0.05, 20), capBandMat,
    0, -0.012, 0,
  );
  capBand.scale.z = 1.06;
  cap.add(capBand);
  // Long wide peak jutting forward — the shadow-caster.
  const peak = mesh(
    THREE,
    new THREE.CylinderGeometry(0.175, 0.175, 0.012, 22, 1, false, -Math.PI / 2, Math.PI),
    capMat, 0, -0.04, 0.075,
  );
  peak.scale.set(1.12, 1, 1.55);
  peak.rotation.x = 0.16;
  cap.add(peak);

  // --- Arms: far too long, thin, uneven. Fingertips reach his shins. ------
  const fingerJoints = [];
  function makeHand(parent, y, scale = 1, extraLong = false) {
    const hand = new THREE.Group();
    hand.position.y = y;
    parent.add(hand);
    const palm = mesh(
      THREE, new THREE.BoxGeometry(0.055 * scale, 0.16 * scale, 0.024 * scale),
      skinMat, 0, -0.07 * scale, 0,
    );
    palm.rotation.x = 0.06;
    hand.add(palm);
    const spreads = [-0.026, -0.009, 0.009, 0.026];
    const lengths = extraLong
      ? [0.15, 0.19, 0.17, 0.125]
      : [0.13, 0.16, 0.145, 0.11];
    spreads.forEach((fx, i) => {
      const base = new THREE.Group();
      base.position.set(fx * scale, -0.148 * scale, 0.003);
      base.rotation.z = fx * 2.1 + (i === 1 ? 0.05 : 0); // one finger strays
      hand.add(base);
      base.add(mesh(
        THREE,
        new THREE.CylinderGeometry(0.008 * scale, 0.006 * scale, lengths[i] * scale, 6),
        skinMat, 0, -lengths[i] * scale / 2, 0,
      ));
      const knuckle = new THREE.Group();
      knuckle.position.y = -lengths[i] * scale;
      base.add(knuckle);
      const seg2 = lengths[i] * 0.85 * scale;
      knuckle.add(mesh(
        THREE,
        new THREE.CylinderGeometry(0.0058 * scale, 0.0028 * scale, seg2, 6),
        skinMat, 0, -seg2 / 2, 0,
      ));
      fingerJoints.push({ base, knuckle, i });
    });
    const thumb = new THREE.Group();
    thumb.position.set(-0.036 * scale, -0.06 * scale, 0.01);
    thumb.rotation.z = 0.5;
    hand.add(thumb);
    thumb.add(mesh(
      THREE,
      new THREE.CylinderGeometry(0.0085 * scale, 0.004 * scale, 0.14 * scale, 6),
      skinMat, 0, -0.07 * scale, 0,
    ));
    fingerJoints.push({ base: thumb, knuckle: null, i: 4 });
    return hand;
  }

  function makeArm(side, upperLen, foreLen) {
    const arm = limb(THREE, coatMat, 0.062, 0.048, upperLen, 12);
    arm.position.set(0.282 * side, side > 0 ? 1.995 : 1.965, 0);
    body.add(arm);
    const fore = limb(THREE, coatMat, 0.047, 0.037, foreLen, 12);
    fore.position.y = -upperLen;
    arm.add(fore);
    // Sleeve ends in tatters, not a cuff: three short dark strips.
    for (let i = 0; i < 3; i++) {
      const strip = coatPanel(THREE, panelDeepMat, 0.045, 0.13 + i * 0.03, side * 3 + i);
      strip.position.set((i - 1) * 0.03, -foreLen + 0.05, (i % 2) * 0.02 - 0.01);
      strip.rotation.y = i * 1.1;
      fore.add(strip);
    }
    return { arm, fore };
  }

  // Left arm (+X): the long one. Hangs past the knee, fingers near the floor
  // of his coat. Right arm (-X): bent, carrying the lamp low.
  const { arm: armL, fore: foreL } = makeArm(1, 0.64, 0.68);
  makeHand(foreL, -0.68, 1.05, true);
  const { arm: armR, fore: foreR } = makeArm(-1, 0.58, 0.52);
  const handR = makeHand(foreR, -0.52, 0.92, false);
  handR.rotation.x = 1.1;

  // --- Signal lamp: smaller, dimmer, caged. It reveals fragments only. ----
  const lampPivot = new THREE.Group();
  lampPivot.position.set(0, -0.58, 0.02);
  foreR.add(lampPivot);
  for (let i = 0; i < 3; i++) {
    const link = mesh(
      THREE, new THREE.TorusGeometry(0.017, 0.004, 6, 12), ironMat,
      0, -0.028 - i * 0.036, 0,
    );
    link.rotation.y = i * (Math.PI / 2);
    lampPivot.add(link);
  }
  const lamp = new THREE.Group();
  lamp.position.y = -0.135;
  lampPivot.add(lamp);
  lamp.add(mesh( // handle arc
    THREE, new THREE.TorusGeometry(0.05, 0.006, 6, 16, Math.PI), ironMat, 0, 0.01, 0,
  ));
  lamp.add(mesh( // chimney cone, tarnished
    THREE, new THREE.CylinderGeometry(0.026, 0.07, 0.065, 14), brassDarkMat, 0, -0.018, 0,
  ));
  lamp.add(mesh( // oil tank base
    THREE, new THREE.CylinderGeometry(0.073, 0.057, 0.045, 14), brassDarkMat, 0, -0.228, 0,
  ));
  const wireGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.17, 5);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    lamp.add(mesh(THREE, wireGeo, ironMat, Math.cos(a) * 0.062, -0.132, Math.sin(a) * 0.062));
  }
  for (const ry of [-0.052, -0.21]) {
    const ring = mesh(THREE, new THREE.TorusGeometry(0.062, 0.004, 6, 20), ironMat, 0, ry, 0);
    ring.rotation.x = Math.PI / 2;
    lamp.add(ring);
  }
  const glass = mesh(
    THREE, new THREE.CylinderGeometry(0.048, 0.053, 0.15, 14, 1, true),
    lampGlassMat, 0, -0.132, 0,
  );
  glass.castShadow = false;
  lamp.add(glass);
  const core = mesh(
    THREE, new THREE.SphereGeometry(0.03, 14, 12), lampCoreMat, 0, -0.136, 0,
  );
  core.scale.y = 1.5;
  core.castShadow = false;
  lamp.add(core);
  const lens = mesh( // small signal lens facing +Z — a coloured point in fog
    THREE, new THREE.CylinderGeometry(0.034, 0.034, 0.01, 16), lampCoreMat, 0, -0.132, 0.058,
  );
  lens.rotation.x = Math.PI / 2;
  lens.castShadow = false;
  lamp.add(lens);

  // Dim and short-ranged on purpose: the lamp lights his hand and the coat
  // edge nearest it, and nothing else. v1.1's 12-intensity lamp lit the
  // whole figure like a stage prop.
  const lampLight = new THREE.PointLight(AMBER, 2.6, 6.5, 1.9);
  lampLight.position.set(-0.06, -0.136, 0.16);
  lamp.add(lampLight);

  const glowMat = new THREE.SpriteMaterial({
    color: AMBER, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  if (glowTex) glowMat.map = glowTex;
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(0.55, 0.55, 1);
  glow.position.y = -0.136;
  glow.renderOrder = 6;
  lamp.add(glow);

  group.userData.lampLight = lampLight;

  // Scare underlight: zero normally; during the caught moment it flares
  // from below the jaw (campfire light) so the dropped jaw, mouth-void
  // and tooth slivers read for one blink. Colour follows the lamp.
  const faceLight = new THREE.PointLight(AMBER, 0, 2.2, 1.8);
  faceLight.position.set(0, -0.3, 0.38);
  headPivot.add(faceLight);

  // --- Presence overlay (DOM): vignette that closes with your heartbeat ---
  let overlay = null;
  let canvasEl = null;
  if (typeof document !== 'undefined') {
    overlay = document.createElement('div');
    overlay.id = 'ghost-presence';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'pointer-events:none', 'z-index:58',
      'opacity:0', 'will-change:opacity,transform',
      'background:radial-gradient(ellipse 108% 88% at 50% 48%,' +
        'transparent 40%, rgba(2,3,3,0.55) 74%, rgba(0,0,0,0.96) 100%)',
      'box-shadow:inset 14px 0 42px rgba(90,10,6,0.20),' +
        'inset -14px 0 42px rgba(10,40,50,0.20)',
    ].join(';');
    document.body.appendChild(overlay);
    canvasEl = document.getElementById('game-canvas');
  }

  // --- Animation / presence state ------------------------------------------
  let aggression = 0;
  let aggressionSmooth = 0;
  let walkPhase = 0;
  let scareTimer = 0;
  let scareReduced = false;
  let twitchCooldown = 2.5;
  let twitchTimer = 0;
  let twitchDir = 1;
  let twitchAxis = 0;
  let headYawTarget = 0;   // stop-motion head: discrete targets, fast settle
  let headYaw = 0;
  let headSnapCooldown = 3;
  let stareTilt = 0;       // tilt that creeps while the player stares

  // Context from main.js (setContext). Stale context => presence decays.
  const ctx = {
    camera: null, playerPos: null, state: 'dormant', active: false,
    hiding: false, visible: false, reducedFlashing: false,
    lastAt: -Infinity,
  };
  const presence = {
    dread: 0, proximity: 0, looking01: 0, observed: false,
    distance: Infinity, state: 'dormant', active: false, hiding: false,
  };
  let heartPhase = 0;
  let lastFov = BASE_FOV;
  const tmpDir = new THREE.Vector3();
  const tmpTo = new THREE.Vector3();

  function setLampColor(hex) {
    const c = new THREE.Color(hex);
    lampLight.color.copy(c);
    lampCoreMat.color.copy(c);
    lampCoreMat.emissive.copy(c);
    lampGlassMat.color.copy(c);
    lampGlassMat.emissive.copy(c);
    glowMat.color.copy(c);
    glintMat.emissive.copy(c);
    faceLight.color.copy(c);
    for (const gm of eyeGlowMats) gm.color.copy(c);
  }

  function setAggression(level01) {
    aggression = clamp01(level01 || 0);
  }

  function setContext(c) {
    if (!c) return;
    if (c.camera) ctx.camera = c.camera;
    if (c.playerPos) ctx.playerPos = c.playerPos;
    ctx.state = c.state || ctx.state;
    ctx.active = !!c.active;
    ctx.hiding = !!c.hiding;
    ctx.visible = !!c.visible;
    ctx.reducedFlashing = !!c.reducedFlashing;
    ctx.lastAt = performance.now();
  }

  function getPresence() {
    return { ...presence };
  }

  // Jumpscare: head snaps sideways-down, jaw drops impossibly, mouth-void
  // opens, shadow shell thins, lamp thrusts up, long arm claws in.
  // Held/decayed by update() for ~1 s (main.js cuts to game-over at 950 ms,
  // 500 ms with reduced flashing — the pose reads instantly either way).
  function scarePose(reducedFlashing = false) {
    scareTimer = 1.0;
    scareReduced = !!reducedFlashing || ctx.reducedFlashing;
    presence.dread = 1;
    headPivot.rotation.set(0.32, 0.18, 0.45);
    jawPivot.rotation.x = 0.62;
    armR.rotation.set(-1.35, 0, -0.08);
    foreR.rotation.set(-0.1, 0, 0);
    armL.rotation.set(-0.95, 0, 0.3);
    foreL.rotation.set(-0.3, 0, 0);
    body.rotation.x = 0.06;
  }

  // Presence visuals: vignette pulse + FOV pulse + micro distortion.
  // Called from update() and from a watchdog so they always clean up.
  function applyPresenceVisuals(dt, t) {
    const dread = presence.dread;
    const reduced = scareReduced || ctx.reducedFlashing;
    // Heartbeat: 55 -> 130 bpm with dread; pulse is the thump shape.
    const bpm = 55 + dread * 75;
    heartPhase = (heartPhase + dt * bpm / 60) % 1;
    const thump = Math.pow(Math.max(0, Math.sin(heartPhase * Math.PI * 2)), 3);
    const pulseAmp = reduced ? 0.35 : 1;

    if (overlay) {
      const o = dread <= 0.01 ? 0
        : clamp01(dread * (0.52 + 0.30 * thump * pulseAmp));
      overlay.style.opacity = o.toFixed(3);
      const s = 1.05 - dread * 0.05 - thump * dread * 0.018 * pulseAmp;
      overlay.style.transform = `scale(${s.toFixed(4)})`;
    }
    if (ctx.camera && Math.abs(ctx.camera.fov - BASE_FOV) < 12) {
      const fov = BASE_FOV - dread * 5 - thump * dread * 1.5 * pulseAmp;
      if (Math.abs(fov - lastFov) > 0.01) {
        ctx.camera.fov = fov;
        ctx.camera.updateProjectionMatrix();
        lastFov = fov;
      }
    }
    if (canvasEl) {
      if (dread < 0.25 || reduced) {
        if (canvasEl.style.transform) canvasEl.style.transform = '';
      } else {
        // Sub-pixel wrongness only at high dread — never a shake show.
        const k = Math.pow((dread - 0.25) / 0.75, 2);
        const jx = Math.sin(t * 39.0) * 1.4 * k;
        const jy = Math.cos(t * 47.0) * 1.1 * k;
        const rot = Math.sin(t * 0.9) * 0.16 * k;
        canvasEl.style.transform =
          `scale(${(1 + dread * 0.014).toFixed(4)}) ` +
          `translate(${jx.toFixed(2)}px, ${jy.toFixed(2)}px) rotate(${rot.toFixed(3)}deg)`;
      }
    }
  }

  // Watchdog: if main.js stops sending context (pause, game over, title,
  // ending), dread decays and every presence effect unwinds by itself.
  if (typeof setInterval !== 'undefined' && typeof document !== 'undefined') {
    setInterval(() => {
      const stale = performance.now() - ctx.lastAt > 2600;
      if (stale && presence.dread > 0 && scareTimer <= 0) {
        presence.dread = Math.max(0, presence.dread - 0.12);
        presence.observed = false;
        applyPresenceVisuals(0.1, performance.now() / 1000);
      }
    }, 100);
  }

  function updatePresence(dt) {
    const stale = performance.now() - ctx.lastAt > 2600;
    let dreadTarget = 0;
    if (!stale && ctx.active && ctx.playerPos) {
      tmpTo.copy(group.position).sub(ctx.playerPos);
      tmpTo.y = 0;
      const dist = tmpTo.length();
      presence.distance = dist;
      presence.proximity = clamp01(1 - dist / 20);
      let looking = 0;
      if (ctx.camera && dist > 0.01) {
        ctx.camera.getWorldDirection(tmpDir);
        tmpTo.normalize();
        // Aim at his head, not his feet, for the looking measure.
        const dot = tmpDir.x * tmpTo.x + tmpDir.z * tmpTo.z;
        looking = smoothstep(0.45, 0.96, dot);
        presence.observed = ctx.visible && dot > 0.72 && dist < 28;
      } else {
        presence.observed = false;
      }
      presence.looking01 = looking;
      const chaseBoost = ctx.state === 'chase' ? 0.28 * presence.proximity : 0;
      const hideBoost = ctx.hiding && dist < 9 ? 0.22 : 0;
      dreadTarget = clamp01(
        Math.pow(presence.proximity, 1.6) * (0.45 + 0.65 * looking)
        + chaseBoost + hideBoost,
      );
      if (!ctx.visible && ctx.state !== 'chase') dreadTarget *= 0.55;
    } else {
      presence.observed = false;
      presence.looking01 = 0;
      presence.proximity = 0;
      presence.distance = Infinity;
    }
    presence.state = ctx.state;
    presence.active = ctx.active && !stale;
    presence.hiding = ctx.hiding;
    if (scareTimer > 0) dreadTarget = 1;
    // Attack fast, release slow — dread lingers after he breaks sight.
    const rate = dreadTarget > presence.dread ? 3.2 : 0.55;
    presence.dread += (dreadTarget - presence.dread) * (1 - Math.exp(-dt * rate));
    if (presence.dread < 0.004) presence.dread = 0;
  }

  function update(dt, t, speed01) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const speed = clamp01(speed01 || 0);
    const agg = aggressionSmooth +=
      (aggression - aggressionSmooth) * (1 - Math.exp(-dt * 2.2));

    if (scareTimer > 0) scareTimer = Math.max(0, scareTimer - dt);
    const scare = scareTimer > 0.35 ? 1 : scareTimer / 0.35;

    updatePresence(dt);
    applyPresenceVisuals(dt, t);

    // Statue rule: observed + not moving + not chasing = almost perfectly
    // still. Only the head tilt creeps. This is the scariest thing he does.
    const statue = presence.observed && speed < 0.05
      && ctx.state !== 'chase' && scare <= 0;
    const stillness = statue ? 0.12 : 1;
    if (statue) stareTilt = Math.min(0.3, stareTilt + dt * 0.045);
    else stareTilt = Math.max(0, stareTilt - dt * 0.25);

    walkPhase += dt * speed * 4.4; // slow glide, no stride bounce
    const ph = walkPhase;
    const stride = Math.sin(ph);
    const breath = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 0.43 + 1.7) * 0.5;

    const shakeAmt = agg > 0.75 ? (agg - 0.75) / 0.25 : 0;
    const shakeX = shakeAmt * 0.005 * Math.sin(t * 43.0);
    const shakeZ = shakeAmt * 0.005 * Math.sin(t * 37.0 + 1.3);

    // Body: gliding hover-sink, stoop deepening into a chase lean. Almost
    // no bob — bobbing is alive, and he is not.
    body.position.y =
      Math.abs(Math.cos(ph)) * 0.018 * speed
      + Math.sin(t * 0.55) * 0.01 * (1 - speed) * stillness
      - agg * 0.045
      - scare * 0.18; // scare: he sinks/looms down into your eye line
    body.position.x = shakeX;
    body.rotation.z =
      stride * 0.032 * speed
      + breath * 0.006 * (1 - speed) * stillness
      + shakeZ;
    body.rotation.y = -stride * 0.05 * speed;
    body.rotation.x = lerp(
      0.05 + agg * 0.15 + speed * 0.04, 0.06, scare,
    );

    // Coat strips lag and stream; in statue mode they barely breathe.
    for (const p of coatPanels) {
      const backness = Math.max(0, -Math.cos(p.a));
      p.pivot.rotation.x = p.flare
        + Math.sin(ph - 0.9 - p.phase * 0.35) * 0.07 * speed
        + backness * speed * 0.15
        + Math.sin(t * 0.5 + p.phase) * 0.014 * (1 - speed * 0.5) * stillness
        + scare * 0.1;
      p.pivot.rotation.z =
        Math.cos(ph - 0.7 - p.phase * 0.3) * 0.04 * speed
        + Math.sin(t * 0.38 + p.phase * 1.3) * 0.01 * stillness;
    }
    // Darkness halo thickens slightly as he hunts / closes in.
    for (const h of haloSprites) {
      h.mat.opacity = h.base * (1 + agg * 0.35 + presence.dread * 0.3 + scare * 0.4);
    }

    // Left arm: hangs too low, near-motionless when statue; rises and
    // reaches in a chase; claws at the camera in the scare.
    armL.rotation.x = lerp(
      -stride * 0.16 * speed - agg * agg * 1.0 - agg * 0.08, -0.95, scare,
    );
    armL.rotation.z = lerp(0.17 + agg * 0.16, 0.3, scare);
    foreL.rotation.x = lerp(
      -0.06 - Math.max(0, -stride) * 0.14 * speed - agg * 0.34, -0.3, scare,
    );
    // Right arm carries the lamp low and forward, higher as he hunts.
    armR.rotation.x = lerp(
      -0.42 + stride * 0.06 * speed - agg * 0.34, -1.35, scare,
    );
    armR.rotation.z = lerp(-0.2 - agg * 0.05, -0.12, scare);
    foreR.rotation.x = lerp(-0.52 + agg * 0.1, -0.1, scare);

    // Fingers: loose and still at rest; slow independent curling when he
    // hunts (each finger on its own clock — nothing moves together).
    const curl = 0.18 + agg * 0.5 + scare * 0.55;
    for (const f of fingerJoints) {
      const wob = Math.sin(t * (0.9 + f.i * 0.23) + f.i * 1.7)
        * 0.09 * agg * stillness;
      f.base.rotation.x = -(curl * 0.5 + wob);
      if (f.knuckle) f.knuckle.rotation.x = -(curl * 0.7 + wob * 1.3);
    }

    // Lamp pendulum, hang-compensated. In statue mode it hangs dead still —
    // a motionless lamp in fog is a wrongness you feel before you name it.
    const hangComp = -(armR.rotation.x + foreR.rotation.x);
    lampPivot.rotation.x = hangComp + lerp(
      Math.sin(ph - 0.8) * 0.36 * speed
        + Math.sin(t * 1.05) * 0.04 * (1 - speed) * stillness
        - agg * 0.1,
      -0.5, scare,
    );
    lampPivot.rotation.z = lerp(
      Math.cos(ph - 0.6) * 0.14 * speed
        + Math.sin(t * 0.8 + 0.8) * 0.03 * (1 - speed) * stillness,
      0.1, scare,
    );

    // Head: counter-stabilised against body sway (it stays level while the
    // coat moves), stop-motion yaw snaps when unobserved, tilt creep while
    // stared at, rare micro-twitch. Chase tilt is extreme and held.
    headSnapCooldown -= dt;
    if (headSnapCooldown <= 0 && scare <= 0) {
      headSnapCooldown = statue
        ? 6 + Math.random() * 6
        : 2.4 + Math.random() * 3.6;
      headYawTarget = statue
        ? headYawTarget // statue: he does not turn. He only tilts.
        : (Math.random() - 0.5) * 0.85 * (1 - agg * 0.7);
    }
    headYaw += (headYawTarget - headYaw) * (1 - Math.exp(-dt * 16));

    twitchCooldown -= dt;
    if (twitchCooldown <= 0 && scare <= 0) {
      twitchTimer = 0.16;
      twitchCooldown = statue
        ? 5 + Math.random() * 7
        : 2.0 + Math.random() * 4.0;
      twitchDir = Math.random() < 0.5 ? -1 : 1;
      twitchAxis = Math.random() < 0.5 ? 0 : 1;
    }
    let twitchYaw = 0;
    let twitchTilt = 0;
    if (twitchTimer > 0) {
      twitchTimer = Math.max(0, twitchTimer - dt);
      const k = Math.sin((1 - twitchTimer / 0.16) * Math.PI);
      if (twitchAxis === 0) twitchYaw = k * 0.3 * twitchDir;
      else twitchTilt = k * 0.24 * twitchDir;
    }

    const headTilt = 0.06 + agg * 0.34 + stareTilt
      + shakeAmt * 0.025 * Math.sin(t * 29);
    headPivot.rotation.z = lerp(
      headTilt + twitchTilt - body.rotation.z * 0.7, 0.45, scare,
    );
    headPivot.rotation.x = lerp(
      0.10 + agg * 0.12 + breath * 0.01 * stillness - body.rotation.x * 0.45,
      0.32, scare,
    );
    headPivot.rotation.y = lerp(
      headYaw + stride * 0.03 * speed + twitchYaw, 0.18, scare,
    );

    // Jaw + mouth-void: slack and barely open while hunting, a tall void
    // for the scare. Teeth exist only inside that moment.
    const mouthOpen = clamp01(agg * agg * 0.55 + presence.dread * 0.2 + scare);
    jawPivot.rotation.x = lerp(
      0.03 + agg * 0.16
        + (agg > 0.4 && agg < 0.9 ? Math.max(0, Math.sin(t * 1.3)) * 0.045 : 0),
      0.62, scare,
    );
    mouth.scale.set(
      0.72 + mouthOpen * 0.3,
      0.08 + mouthOpen * 2.6,
      0.4,
    );
    // The whole jaw dislocates downward in the scare.
    jawPivot.position.y = 0.02 - scare * 0.07;
    mouth.position.y = -0.035 - mouthOpen * 0.04;
    teeth.scale.set(1.35, Math.max(0.001, scare * 1.5), 1);

    // Shadow shell: solid void normally; thins for the scare reveal and
    // very slightly at point-blank range, so close inspection is rewarded
    // with a shape you wish you had not resolved.
    const closeReveal = smoothstep(3.2, 1.2, presence.distance) * 0.18;
    shadowMat.opacity = 0.97 - scare * 0.52 - closeReveal;

    // Eye glints: pinpricks that exist only close up. At distance there is
    // the lamp, and nothing above it. That is the point.
    const glintK = clamp01(
      smoothstep(9, 3.5, presence.distance) * (0.35 + agg * 0.65) + scare,
    );
    glintMat.emissiveIntensity = glintK * 2.4;
    for (const gm of eyeGlowMats) gm.opacity = glintK * 0.42;

    faceLight.intensity = scare * (scareReduced ? 0.85 : 1.7);

    // Lamp light: low steady burn, irregular guttering as he hunts.
    // Reduced flashing = steady lamp, no gutter.
    let flicker = 1 + Math.sin(t * 9.7) * 0.025 + Math.sin(t * 21.3) * 0.015;
    if (agg > 0.65 && !ctx.reducedFlashing) {
      const gutter = Math.sin(t * 31.0) * Math.sin(t * 11.7 + 2.0)
        * Math.sin(t * 4.9);
      flicker += shakeAmt * (gutter * 0.42 - 0.12);
      if (Math.sin(t * 2.3) > 0.985) flicker *= 0.45; // rare near-death dip
    }
    const intensity = 2.6 * Math.max(0.3, flicker) * (1 + scare * 0.9);
    lampLight.intensity = intensity;
    lampCoreMat.emissiveIntensity = 2.2 * (intensity / 2.6);
    lampGlassMat.emissiveIntensity = 0.6 * (intensity / 2.6);
    const glowScale = 0.55 * (0.9 + 0.2 * (intensity / 2.6));
    glow.scale.set(glowScale, glowScale, 1);
    glowMat.opacity = 0.3 + 0.16 * Math.min(1.5, intensity / 2.6);
  }

  update(0.016, 0, 0); // settle into the standing pose for frame one

  return {
    group, setLampColor, setAggression, update, scarePose,
    setContext, getPresence,
  };
}
