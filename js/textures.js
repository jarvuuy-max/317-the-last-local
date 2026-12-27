// textures.js — photo PBR textures (v2.0 realism) over procedural fallback
// for "3:17 — The Last Local". Surface photos: Poly Haven CC0 sets via
// Wikimedia Commons, graded/processed into assets/textures/ (full source +
// license list in hidden_files/v2-licenses.md of the goal workspace).
// Framed prints are real Indian station photographs (CC BY / CC BY-SA).
// If any photo fails to load, the procedural canvas texture stays in place,
// so the game still runs from a bare checkout. Signage/posters/clock stay
// procedural: fictional station, no real branding.

const CREAM = '#d8c9a3';
const CREAM_LIGHT = '#e9dcba';
const GREEN = '#1d3b2a';
const GREEN_LIGHT = '#2a5240';
const OXIDE = '#7a2e1d';
const MAROON = '#5e2320';
const SOOT = '#171512';
const AMBER = '#e8a33d';

const FONT = "'Arial Narrow', Arial, sans-serif";

// ---------- deterministic rng ----------
function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rr = (rng, lo, hi) => lo + rng() * (hi - lo);
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// ---------- shared grime helpers ----------
function grain(ctx, w, h, rng, n, alpha, light) {
  for (let i = 0; i < n; i++) {
    const v = rng();
    ctx.fillStyle = light && v > 0.5
      ? `rgba(255,246,220,${alpha * rng()})`
      : `rgba(10,8,5,${alpha * rng()})`;
    ctx.fillRect(rng() * w, rng() * h, rr(rng, 1, 2.6), rr(rng, 1, 2.6));
  }
}

function blotches(ctx, w, h, rng, n, colors, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = rng() * h, r = rr(rng, rMin, rMax);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = pick(rng, colors);
    g.addColorStop(0, col.replace('A', String(alpha * rr(rng, 0.5, 1))));
    g.addColorStop(1, col.replace('A', '0'));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
}

// dark water stain with a tide-line ring
function waterStain(ctx, x, y, r, rng, strength = 0.32) {
  const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
  g.addColorStop(0, `rgba(74,58,34,${strength})`);
  g.addColorStop(0.78, `rgba(74,58,34,${strength * 0.55})`);
  g.addColorStop(0.92, `rgba(52,40,22,${strength * 1.15})`);
  g.addColorStop(1, 'rgba(52,40,22,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  // irregular blob outline
  const pts = 14;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rad = r * rr(rng, 0.72, 1.08);
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad * rr(rng, 0.75, 1);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

// vertical drip / rust / soot streaks from a y origin
function streaks(ctx, w, rng, n, y0, lenMin, lenMax, color, alpha, widthMax = 7) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w, len = rr(rng, lenMin, lenMax), wd = rr(rng, 1.5, widthMax);
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, color.replace('A', String(alpha * rr(rng, 0.5, 1))));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, wd, len);
  }
}

// monsoon damp rising from the floor line, irregular top edge
function dampBottom(ctx, w, h, rng, heightFrac = 0.3, strength = 0.55) {
  const baseY = h * (1 - heightFrac);
  ctx.beginPath();
  ctx.moveTo(0, h);
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const y = baseY + Math.sin(i * 1.7 + rng() * 2) * h * 0.035 + rr(rng, -h * 0.03, h * 0.03);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h); ctx.closePath();
  const g = ctx.createLinearGradient(0, baseY - h * 0.06, 0, h);
  g.addColorStop(0, 'rgba(38,44,30,0)');
  g.addColorStop(0.45, `rgba(36,42,28,${strength * 0.55})`);
  g.addColorStop(1, `rgba(16,20,14,${strength})`);
  ctx.fillStyle = g; ctx.fill();
  // green-black mould speckles concentrated low
  for (let i = 0; i < 900; i++) {
    const y = h - Math.pow(rng(), 1.8) * h * heightFrac * 1.25;
    ctx.fillStyle = `rgba(20,34,20,${rr(rng, 0.08, 0.4)})`;
    ctx.beginPath(); ctx.arc(rng() * w, y, rr(rng, 0.8, 3.4), 0, Math.PI * 2); ctx.fill();
  }
  // salt efflorescence flecks just above the damp line
  for (let i = 0; i < 260; i++) {
    const y = baseY + rr(rng, -h * 0.05, h * 0.1);
    ctx.fillStyle = `rgba(235,228,205,${rr(rng, 0.05, 0.3)})`;
    ctx.fillRect(rng() * w, y, rr(rng, 1, 4), rr(rng, 1, 2.5));
  }
}

function sootTop(ctx, w, h, rng, frac = 0.22, strength = 0.5) {
  const g = ctx.createLinearGradient(0, 0, 0, h * frac);
  g.addColorStop(0, `rgba(8,7,6,${strength})`);
  g.addColorStop(1, 'rgba(8,7,6,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * frac);
  streaks(ctx, w, rng, 26, 0, h * 0.08, h * 0.42, 'rgba(10,9,7,A)', 0.35, 10);
}

// random-walk crack with occasional branches
function crack(ctx, x, y, len, rng, color = 'rgba(24,20,14,0.75)', width = 1.6) {
  let angle = rr(rng, 0, Math.PI * 2);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  const segs = Math.max(4, Math.floor(len / 14));
  for (let i = 0; i < segs; i++) {
    angle += rr(rng, -0.55, 0.55);
    x += Math.cos(angle) * rr(rng, 8, 20);
    y += Math.sin(angle) * rr(rng, 8, 20);
    ctx.lineTo(x, y);
    if (rng() < 0.16) { // branch
      ctx.moveTo(x, y);
      let bx = x, by = y, ba = angle + rr(rng, -1.2, 1.2);
      for (let j = 0; j < 4; j++) {
        ba += rr(rng, -0.4, 0.4);
        bx += Math.cos(ba) * rr(rng, 6, 14); by += Math.sin(ba) * rr(rng, 6, 14);
        ctx.lineTo(bx, by);
      }
      ctx.moveTo(x, y);
    }
  }
  ctx.stroke();
}

// peeling paint / plaster patch: irregular flake revealing under-layer
function peelPatch(ctx, x, y, r, rng, under, edge) {
  ctx.beginPath();
  const pts = 11;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rad = r * rr(rng, 0.45, 1.05);
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad * 0.8;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = under; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke();
  // curled flake highlight on one side
  ctx.fillStyle = 'rgba(255,250,230,0.20)';
  ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.34, 0, Math.PI * 2); ctx.fill();
}

function scratches(ctx, w, h, rng, n, color, alpha) {
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = rng() * h, a = rr(rng, -0.5, 0.5) + (rng() < 0.5 ? 0 : Math.PI / 2);
    const len = rr(rng, 14, 110);
    ctx.strokeStyle = color.replace('A', String(alpha * rr(rng, 0.4, 1)));
    ctx.lineWidth = rr(rng, 0.7, 2.2);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
}

function vignette(ctx, w, h, strength = 0.34) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.74);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(5,4,3,${strength})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // grime-darkened edges
  ctx.strokeStyle = 'rgba(10,8,5,0.35)'; ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, w, h);
}

function scuffs(ctx, w, h, rng, n, yMinFrac, color) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = h * rr(rng, yMinFrac, 1);
    ctx.strokeStyle = color.replace('A', String(rr(rng, 0.12, 0.45)));
    ctx.lineWidth = rr(rng, 1, 4);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rr(rng, -40, 40), y + rr(rng, -12, 12), x + rr(rng, -80, 80), y + rr(rng, -20, 20));
    ctx.stroke();
  }
}

// Hand-painted lettering: per-letter jitter for Latin, whole-string for
// Devanagari (per-letter drawing would break conjuncts/matras), then
// paint-wear speckles in the background colour knocked back over the glyphs.
function paintedText(ctx, text, cx, cy, px, fg, rng, wearColor, opts = {}) {
  const weight = opts.weight || 700;
  const spacing = opts.spacing != null ? opts.spacing : px * 0.06;
  ctx.font = `${weight} ${px}px ${FONT}`;
  ctx.textBaseline = 'middle';
  const hasDeva = /[\u0900-\u097F]/.test(text);
  ctx.fillStyle = fg;
  let totalW;
  if (hasDeva) {
    totalW = ctx.measureText(text).width;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rr(rng, -0.006, 0.006));
    ctx.textAlign = 'center';
    // double-strike for brush opacity variation
    ctx.globalAlpha = 0.88; ctx.fillText(text, rr(rng, -0.7, 0.7), rr(rng, -0.7, 0.7));
    ctx.globalAlpha = 1; ctx.fillText(text, 0, 0);
    ctx.restore();
  } else {
    const chars = [...text];
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    totalW = widths.reduce((s, v) => s + v, 0) + spacing * (chars.length - 1);
    let x = cx - totalW / 2;
    ctx.textAlign = 'left';
    chars.forEach((ch, i) => {
      ctx.save();
      ctx.translate(x + widths[i] / 2, cy + rr(rng, -px * 0.022, px * 0.022));
      ctx.rotate(rr(rng, -0.02, 0.02));
      ctx.globalAlpha = rr(rng, 0.82, 1);
      ctx.textAlign = 'center';
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      x += widths[i] + spacing;
    });
    ctx.globalAlpha = 1;
  }
  // paint wear: knock background-coloured flecks out of the letterforms
  if (wearColor) {
    const wear = opts.wear != null ? opts.wear : 0.5;
    const n = Math.floor(totalW * px * 0.012 * wear);
    ctx.fillStyle = wearColor;
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = rr(rng, 0.25, 0.9);
      ctx.fillRect(
        cx - totalW / 2 + rng() * totalW,
        cy + rr(rng, -px * 0.42, px * 0.42),
        rr(rng, 1, 3.4), rr(rng, 1, 2.6));
    }
    ctx.globalAlpha = 1;
  }
  return totalW;
}

// fit font size so painted text fits maxW
function fitPx(ctx, text, startPx, maxW, weight = 700, spacingFrac = 0.06) {
  let px = startPx;
  while (px > 8) {
    ctx.font = `${weight} ${px}px ${FONT}`;
    const w = ctx.measureText(text).width + px * spacingFrac * Math.max(0, text.length - 1);
    if (w <= maxW) break;
    px -= 2;
  }
  return px;
}

function bolts(ctx, w, h, rng, inset = 22, r = 7) {
  const spots = [[inset, inset], [w - inset, inset], [inset, h - inset], [w - inset, h - inset]];
  for (const [x, y] of spots) {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, '#8a7a5c'); g.addColorStop(0.6, '#4c4232'); g.addColorStop(1, '#241d14');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    const a = rng() * Math.PI;
    ctx.moveTo(x - Math.cos(a) * r * 0.7, y - Math.sin(a) * r * 0.7);
    ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
    ctx.stroke();
    // rust weep below bolt
    const rg = ctx.createLinearGradient(0, y, 0, y + r * 7);
    rg.addColorStop(0, 'rgba(122,62,28,0.5)'); rg.addColorStop(1, 'rgba(122,62,28,0)');
    ctx.fillStyle = rg; ctx.fillRect(x - r * 0.45, y, r * 0.9, r * 7);
  }
}

// ---------- individual painters ----------

function paintConcrete(ctx, w, h, rng) {
  ctx.fillStyle = '#67655d'; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 46, ['rgba(52,50,44,A)', 'rgba(128,124,110,A)', 'rgba(88,82,66,A)'], 40, 190, 0.4);
  // exposed aggregate
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = pick(rng, ['rgba(150,146,132,0.5)', 'rgba(40,38,34,0.5)', 'rgba(110,100,84,0.5)']);
    ctx.beginPath(); ctx.arc(rng() * w, rng() * h, rr(rng, 0.7, 2.8), 0, Math.PI * 2); ctx.fill();
  }
  waterStain(ctx, w * 0.28, h * 0.34, 110, rng, 0.26);
  waterStain(ctx, w * 0.78, h * 0.72, 140, rng, 0.3);
  blotches(ctx, w, h, rng, 14, ['rgba(18,18,16,A)'], 24, 90, 0.42); // oil / soot
  for (let i = 0; i < 5; i++) crack(ctx, rng() * w, rng() * h, rr(rng, 90, 260), rng);
  scratches(ctx, w, h, rng, 22, 'rgba(190,184,164,A)', 0.25);
  grain(ctx, w, h, rng, 5200, 0.16, true);
}

// Wet platform stone: dark rain-soaked slabs. When rctx is given it also
// paints the matching roughness map (dark = smooth/wet sheen, light = rough)
// so lamp light pools and puddles shine instead of reading flat.
function paintPlatformStone(ctx, w, h, rng, rctx) {
  ctx.fillStyle = '#3a3934'; ctx.fillRect(0, 0, w, h);
  if (rctx) { rctx.fillStyle = '#8c8c8c'; rctx.fillRect(0, 0, w, h); }
  const cols = 2, rows = 2, sw = w / cols, sh = h / rows, joint = 9;
  for (let rI = 0; rI < rows; rI++) {
    for (let cI = 0; cI < cols; cI++) {
      const x = cI * sw, y = rI * sh;
      const tone = pick(rng, ['#4c4a42', '#45433c', '#514e44', '#403e37']);
      ctx.fillStyle = tone;
      ctx.fillRect(x + joint / 2, y + joint / 2, sw - joint, sh - joint);
      // worn centre lighter, edges darker (bevel feel)
      const g = ctx.createRadialGradient(x + sw / 2, y + sh / 2, 20, x + sw / 2, y + sh / 2, sw * 0.72);
      g.addColorStop(0, 'rgba(214,204,176,0.14)');
      g.addColorStop(1, 'rgba(10,10,8,0.34)');
      ctx.fillStyle = g; ctx.fillRect(x + joint / 2, y + joint / 2, sw - joint, sh - joint);
      ctx.strokeStyle = 'rgba(220,210,184,0.16)'; ctx.lineWidth = 2;
      ctx.strokeRect(x + joint / 2 + 2, y + joint / 2 + 2, sw - joint - 4, sh - joint - 4);
      // chipped corners
      for (let i = 0; i < 3; i++) {
        peelPatch(ctx, x + pick(rng, [joint, sw - joint]) + rr(rng, -6, 6),
          y + pick(rng, [joint, sh - joint]) + rr(rng, -6, 6), rr(rng, 7, 18), rng,
          'rgba(38,36,30,0.85)', 'rgba(20,19,16,0.6)');
      }
    }
  }
  // expansion joints, deep and weed-dark
  ctx.fillStyle = 'rgba(14,14,11,0.9)';
  ctx.fillRect(w / 2 - joint / 2, 0, joint, h);
  ctx.fillRect(0, h / 2 - joint / 2, w, joint);
  ctx.fillStyle = 'rgba(40,58,32,0.5)';
  for (let i = 0; i < 160; i++) { // moss in joints
    const onV = rng() < 0.5;
    ctx.fillRect(onV ? w / 2 + rr(rng, -5, 5) : rng() * w,
      onV ? rng() * h : h / 2 + rr(rng, -5, 5), rr(rng, 1, 4), rr(rng, 1, 3));
  }
  // broad rain-wet darkening: most of the slab is soaked, edges stay rough
  blotches(ctx, w, h, rng, 30, ['rgba(12,14,15,A)', 'rgba(24,26,24,A)'], 60, 220, 0.5);
  if (rctx) blotches(rctx, w, h, rng, 30, ['rgba(38,38,38,A)', 'rgba(70,70,70,A)'], 60, 220, 0.55);
  // puddle-dark patches with a faint sky sheen rim; mirror-smooth in roughness
  for (let i = 0; i < 5; i++) {
    const x = rng() * w, y = rng() * h, r = rr(rng, 46, 115), rot = rng() * 0.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(13,18,23,0.85)');
    g.addColorStop(0.85, 'rgba(19,25,30,0.6)');
    g.addColorStop(1, 'rgba(19,25,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.62, rot, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(170,190,205,0.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y - 2, r * 0.86, r * 0.52, rot, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
    if (rctx) {
      const rg = rctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(8,8,8,0.96)');
      rg.addColorStop(0.85, 'rgba(20,20,20,0.8)');
      rg.addColorStop(1, 'rgba(20,20,20,0)');
      rctx.fillStyle = rg;
      rctx.beginPath(); rctx.ellipse(x, y, r, r * 0.62, rot, 0, Math.PI * 2); rctx.fill();
    }
  }
  // algae film in the low corners + grit washed into the joints
  blotches(ctx, w, h, rng, 16, ['rgba(34,54,32,A)', 'rgba(20,20,16,A)'], 26, 110, 0.4);
  blotches(ctx, w, h, rng, 22, ['rgba(88,82,66,A)'], 20, 90, 0.3);
  for (let i = 0; i < 4; i++) crack(ctx, rng() * w, rng() * h, rr(rng, 70, 200), rng);
  grain(ctx, w, h, rng, 5200, 0.15, true);
  if (rctx) grain(rctx, w, h, rng, 2600, 0.2, true);
}

function paintWallPlaster(ctx, w, h, rng) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#cdbb92'); g.addColorStop(0.55, CREAM); g.addColorStop(1, '#b3a37e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 40, ['rgba(168,148,104,A)', 'rgba(226,212,176,A)', 'rgba(140,124,88,A)'], 40, 180, 0.36);
  // whitewash brush bands, faint horizontal sweeps
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(240,230,200,${rr(rng, 0.03, 0.1)})`;
    ctx.fillRect(0, rng() * h, w, rr(rng, 6, 26));
  }
  waterStain(ctx, w * 0.22, h * 0.2, 120, rng, 0.34);
  waterStain(ctx, w * 0.72, h * 0.46, 150, rng, 0.3);
  waterStain(ctx, w * 0.5, h * 0.82, 100, rng, 0.26);
  streaks(ctx, w, rng, 34, 0, h * 0.2, h * 0.75, 'rgba(96,78,46,A)', 0.34, 9);
  // peeling to grey render / brick beneath
  for (let i = 0; i < 9; i++) {
    peelPatch(ctx, rng() * w, rr(rng, h * 0.15, h * 0.92), rr(rng, 16, 58), rng,
      pick(rng, ['#8d8271', '#7c5a44', '#6f6353']), 'rgba(90,76,52,0.75)');
  }
  // pale ghost rectangle where a notice board hung for decades
  ctx.fillStyle = 'rgba(240,230,200,0.13)';
  ctx.fillRect(w * 0.3, h * 0.16, w * 0.42, h * 0.3);
  ctx.strokeStyle = 'rgba(90,76,52,0.28)'; ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.3, h * 0.16, w * 0.42, h * 0.3);
  ctx.fillStyle = 'rgba(60,44,26,0.55)';
  for (const [nx, ny] of [[0.32, 0.19], [0.7, 0.19], [0.32, 0.43], [0.7, 0.43]]) {
    ctx.beginPath(); ctx.arc(w * nx, h * ny, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 6; i++) crack(ctx, rng() * w, rng() * h * 0.7, rr(rng, 90, 300), rng, 'rgba(60,48,30,0.65)', 1.4);
  sootTop(ctx, w, h, rng, 0.18, 0.34);
  dampBottom(ctx, w, h, rng, 0.26, 0.46);
  grain(ctx, w, h, rng, 4600, 0.13, true);
}

function paintWallGreen(ctx, w, h, rng) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, GREEN_LIGHT); g.addColorStop(0.18, GREEN); g.addColorStop(1, '#12261a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // worn cream dividing line + oxide pinstripe at the top of the band
  ctx.fillStyle = 'rgba(216,201,163,0.85)'; ctx.fillRect(0, 6, w, 9);
  ctx.fillStyle = 'rgba(122,46,29,0.8)'; ctx.fillRect(0, 19, w, 4);
  for (let i = 0; i < 500; i++) { // wear knocked out of the line
    ctx.fillStyle = `rgba(29,59,42,${rr(rng, 0.3, 0.95)})`;
    ctx.fillRect(rng() * w, rr(rng, 4, 24), rr(rng, 1, 6), rr(rng, 1, 4));
  }
  blotches(ctx, w, h, rng, 34, ['rgba(10,26,17,A)', 'rgba(58,96,70,A)', 'rgba(20,40,28,A)'], 36, 170, 0.42);
  // brush strokes, vertical
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(${rng() < 0.5 ? '70,110,84' : '8,22,14'},${rr(rng, 0.04, 0.12)})`;
    ctx.fillRect(rng() * w, 24, rr(rng, 3, 12), h);
  }
  // peeling to cream plaster beneath
  for (let i = 0; i < 11; i++) {
    peelPatch(ctx, rng() * w, rr(rng, h * 0.2, h * 0.95), rr(rng, 12, 46), rng,
      pick(rng, ['#c9b98f', '#a08e68', '#7c5a44']), 'rgba(10,24,16,0.8)');
  }
  scuffs(ctx, w, h, rng, 46, 0.45, 'rgba(216,201,163,A)');   // shoe / luggage scuffs
  scuffs(ctx, w, h, rng, 30, 0.6, 'rgba(6,10,7,A)');
  scratches(ctx, w, h, rng, 26, 'rgba(216,201,163,A)', 0.4);
  streaks(ctx, w, rng, 22, 0, h * 0.25, h * 0.8, 'rgba(8,16,11,A)', 0.4, 8);
  for (let i = 0; i < 4; i++) crack(ctx, rng() * w, rng() * h, rr(rng, 70, 220), rng, 'rgba(6,14,9,0.8)', 1.4);
  dampBottom(ctx, w, h, rng, 0.34, 0.66);
  grain(ctx, w, h, rng, 4400, 0.14, true);
}

function paintBrick(ctx, w, h, rng) {
  ctx.fillStyle = '#9a8c74'; ctx.fillRect(0, 0, w, h); // lime mortar
  const bh = 42, bw = 118, m = 7;
  const tones = ['#7d4030', '#8a4a34', '#6e3628', '#93553a', '#5f3226', '#7a4636'];
  let row = 0;
  for (let y = -bh; y < h + bh; y += bh + m, row++) {
    const off = row % 2 ? -bw / 2 : 0;
    for (let x = off - bw; x < w + bw; x += bw + m) {
      ctx.fillStyle = pick(rng, tones);
      ctx.fillRect(x, y, bw, bh);
      const g = ctx.createLinearGradient(x, y, x, y + bh);
      g.addColorStop(0, 'rgba(255,220,190,0.13)');
      g.addColorStop(1, 'rgba(20,8,4,0.34)');
      ctx.fillStyle = g; ctx.fillRect(x, y, bw, bh);
      // kiln speckle + pitting
      for (let i = 0; i < 46; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(30,14,8,0.35)' : 'rgba(232,190,150,0.28)';
        ctx.fillRect(x + rng() * bw, y + rng() * bh, rr(rng, 1, 3), rr(rng, 1, 2.4));
      }
      if (rng() < 0.14) { // spalled face
        peelPatch(ctx, x + bw * rng(), y + bh * rng(), rr(rng, 10, 26), rng,
          'rgba(52,30,22,0.9)', 'rgba(30,16,10,0.7)');
      }
      if (rng() < 0.1) { // over-fired dark header
        ctx.fillStyle = 'rgba(26,20,18,0.55)'; ctx.fillRect(x, y, bw, bh);
      }
    }
  }
  // remnants of whitewash clinging in patches
  blotches(ctx, w, h, rng, 16, ['rgba(226,214,182,A)'], 40, 150, 0.34);
  streaks(ctx, w, rng, 26, 0, h * 0.2, h * 0.8, 'rgba(24,18,12,A)', 0.4, 9);
  blotches(ctx, w, h, rng, 14, ['rgba(16,20,14,A)'], 40, 150, 0.34); // damp patches, no hard band (texture tiles)
  grain(ctx, w, h, rng, 4800, 0.15, true);
}

function paintRustMetal(ctx, w, h, rng) {
  ctx.fillStyle = '#3a3733'; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 44, ['rgba(20,19,17,A)', 'rgba(92,88,80,A)', 'rgba(58,52,44,A)'], 36, 180, 0.45);
  // rust blooms: layered oxide oranges/browns with pitted centres
  for (let i = 0; i < 42; i++) {
    const x = rng() * w, y = rng() * h, r = rr(rng, 14, 86);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(66,32,16,${rr(rng, 0.65, 0.95)})`);
    g.addColorStop(0.45, `rgba(138,72,32,${rr(rng, 0.5, 0.85)})`);
    g.addColorStop(0.8, 'rgba(160,96,44,0.28)');
    g.addColorStop(1, 'rgba(160,96,44,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    for (let j = 0; j < 40; j++) {
      const a = rng() * Math.PI * 2, d = Math.pow(rng(), 0.6) * r;
      ctx.fillStyle = pick(rng, ['rgba(40,18,8,0.8)', 'rgba(196,116,52,0.7)', 'rgba(110,52,22,0.8)']);
      ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, rr(rng, 1, 3.4), rr(rng, 1, 3));
    }
    // weep below bloom
    const wg = ctx.createLinearGradient(0, y, 0, y + r * rr(rng, 1.6, 3.2));
    wg.addColorStop(0, 'rgba(122,62,28,0.42)'); wg.addColorStop(1, 'rgba(122,62,28,0)');
    ctx.fillStyle = wg; ctx.fillRect(x - r * 0.16, y, r * 0.32, r * 3);
  }
  // flaking scale
  for (let i = 0; i < 16; i++) {
    peelPatch(ctx, rng() * w, rng() * h, rr(rng, 10, 40), rng,
      pick(rng, ['#57524a', '#2c2a26', '#6e3a1e']), 'rgba(16,12,8,0.8)');
  }
  scratches(ctx, w, h, rng, 34, 'rgba(196,188,168,A)', 0.4);
  grain(ctx, w, h, rng, 6000, 0.18, true);
  vignette(ctx, w, h, 0.3);
}

function paintCorrugated(ctx, w, h, rng) {
  ctx.fillStyle = '#4c4f4c'; ctx.fillRect(0, 0, w, h);
  const period = 64;
  for (let x = 0; x < w; x++) {
    const s = Math.sin((x / period) * Math.PI * 2);
    const light = 0.5 + s * 0.5;
    ctx.fillStyle = `rgb(${Math.round(52 + light * 62)},${Math.round(56 + light * 62)},${Math.round(54 + light * 56)})`;
    ctx.fillRect(x, 0, 1, h);
  }
  // sheet seams (horizontal laps) with shadow line
  for (const y of [h * 0.34, h * 0.68]) {
    ctx.fillStyle = 'rgba(12,12,11,0.75)'; ctx.fillRect(0, y, w, 5);
    ctx.fillStyle = 'rgba(210,214,200,0.22)'; ctx.fillRect(0, y + 5, w, 3);
  }
  // screw heads along seams, rust weeping from each
  for (const y of [h * 0.34 - 16, h * 0.68 - 16, 22]) {
    for (let x = 32; x < w; x += period) {
      ctx.fillStyle = '#2c2a26';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(220,222,208,0.5)';
      ctx.beginPath(); ctx.arc(x - 1.6, y - 1.6, 1.8, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, y, 0, y + rr(rng, 60, 170));
      g.addColorStop(0, 'rgba(130,66,30,0.55)'); g.addColorStop(1, 'rgba(130,66,30,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 3.4, y, 6.8, 170);
    }
  }
  blotches(ctx, w, h, rng, 36, ['rgba(122,62,28,A)', 'rgba(24,26,22,A)', 'rgba(96,104,92,A)'], 30, 150, 0.4);
  streaks(ctx, w, rng, 40, 0, h * 0.3, h, 'rgba(110,58,26,A)', 0.36, 6);
  blotches(ctx, w, h, rng, 14, ['rgba(42,66,38,A)'], 36, 130, 0.32); // moss wash
  grain(ctx, w, h, rng, 5000, 0.16, true);
}

function woodBase(ctx, w, h, rng, tones, plankH, dark) {
  ctx.fillStyle = tones[0]; ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += plankH) {
    ctx.fillStyle = pick(rng, tones);
    ctx.fillRect(0, y, w, plankH);
    // long grain: wavy horizontal lines
    for (let i = 0; i < 30; i++) {
      const gy = y + rng() * plankH;
      ctx.strokeStyle = rng() < 0.6
        ? `rgba(28,18,10,${rr(rng, 0.14, 0.42)})`
        : `rgba(214,178,128,${rr(rng, 0.08, 0.24)})`;
      ctx.lineWidth = rr(rng, 0.7, 2.2);
      ctx.beginPath(); ctx.moveTo(-6, gy);
      for (let x = 0; x <= w; x += 42) {
        ctx.lineTo(x, gy + Math.sin(x * 0.02 + i) * rr(rng, 1, 4.4));
      }
      ctx.stroke();
    }
    // knots
    for (let i = 0, n = Math.floor(rr(rng, 0, 3)); i < n; i++) {
      const kx = rng() * w, ky = y + plankH * rr(rng, 0.25, 0.75);
      for (let rI = 9; rI > 1; rI -= 2.4) {
        ctx.strokeStyle = `rgba(30,19,10,${0.24 + (9 - rI) * 0.06})`;
        ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.ellipse(kx, ky, rI * 1.5, rI, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(18,11,6,0.9)';
      ctx.beginPath(); ctx.ellipse(kx, ky, 3.4, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    }
    // plank gap + top highlight
    ctx.fillStyle = 'rgba(8,5,3,0.9)'; ctx.fillRect(0, y + plankH - 3, w, 3);
    ctx.fillStyle = 'rgba(230,200,150,0.13)'; ctx.fillRect(0, y, w, 2);
    // nail heads
    for (const nx of [18, w - 18]) {
      ctx.fillStyle = dark ? '#191512' : '#2c241c';
      ctx.beginPath(); ctx.arc(nx, y + plankH / 2, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(140,80,40,0.4)';
      ctx.fillRect(nx - 2, y + plankH / 2, 4, rr(rng, 10, 30));
    }
  }
}

function paintWood(ctx, w, h, rng) {
  woodBase(ctx, w, h, rng, ['#7a5a3a', '#86643f', '#6e5033', '#7f5e3c'], 86, false);
  blotches(ctx, w, h, rng, 24, ['rgba(40,26,14,A)', 'rgba(196,160,110,A)'], 36, 150, 0.34);
  for (let i = 0; i < 5; i++) crack(ctx, rng() * w, rng() * h, rr(rng, 60, 180), rng, 'rgba(26,16,8,0.7)', 1.5);
  grain(ctx, w, h, rng, 4200, 0.14, true);
  vignette(ctx, w, h, 0.24);
}

function paintWoodDark(ctx, w, h, rng) {
  woodBase(ctx, w, h, rng, ['#3d2c1e', '#463322', '#35261a', '#402f20'], 104, true);
  // creosote/oil soak + grey weathering
  blotches(ctx, w, h, rng, 34, ['rgba(8,6,4,A)', 'rgba(110,104,92,A)', 'rgba(52,38,24,A)'], 40, 180, 0.46);
  for (let i = 0; i < 8; i++) crack(ctx, rng() * w, rng() * h, rr(rng, 80, 260), rng, 'rgba(5,3,2,0.85)', 2);
  scratches(ctx, w, h, rng, 18, 'rgba(190,170,140,A)', 0.28);
  dampBottom(ctx, w, h, rng, 0.22, 0.5);
  grain(ctx, w, h, rng, 4600, 0.16, true);
  vignette(ctx, w, h, 0.3);
}

function paintPaper(ctx, w, h, rng) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.75);
  g.addColorStop(0, '#e3d3ab'); g.addColorStop(0.75, '#d5c193'); g.addColorStop(1, '#a98f5f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // foxing spots
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = `rgba(140,102,52,${rr(rng, 0.08, 0.4)})`;
    ctx.beginPath(); ctx.arc(rng() * w, rng() * h, rr(rng, 0.7, 3.6), 0, Math.PI * 2); ctx.fill();
  }
  waterStain(ctx, w * 0.82, h * 0.16, 90, rng, 0.3);
  waterStain(ctx, w * 0.14, h * 0.88, 110, rng, 0.34);
  // ruled lines + red margin
  ctx.strokeStyle = 'rgba(90,110,140,0.4)'; ctx.lineWidth = 1.4;
  for (let y = 74; y < h - 30; y += 34) {
    ctx.beginPath(); ctx.moveTo(26, y); ctx.lineTo(w - 26, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(160,60,44,0.5)';
  ctx.beginPath(); ctx.moveTo(64, 20); ctx.lineTo(64, h - 20); ctx.stroke();
  // faded handwriting: uneven ink strokes riding the rules
  for (let y = 74; y < h - 44; y += 34) {
    if (rng() < 0.18) continue;
    let x = 78 + rr(rng, 0, 26);
    const endX = w - rr(rng, 40, 190);
    ctx.strokeStyle = `rgba(38,42,66,${rr(rng, 0.4, 0.72)})`;
    ctx.lineWidth = 1.7; ctx.lineCap = 'round';
    while (x < endX) {
      const wordW = rr(rng, 26, 74);
      ctx.beginPath(); ctx.moveTo(x, y - 5);
      for (let sx = 0; sx <= wordW; sx += 5) {
        ctx.lineTo(x + sx, y - 5 - Math.abs(Math.sin(sx * 0.55 + rng())) * rr(rng, 4, 13));
      }
      ctx.stroke();
      x += wordW + rr(rng, 10, 22);
    }
  }
  // fold creases
  ctx.fillStyle = 'rgba(90,70,40,0.28)'; ctx.fillRect(w / 2 - 1, 0, 2, h);
  ctx.fillStyle = 'rgba(255,248,224,0.3)'; ctx.fillRect(w / 2 + 1, 0, 2, h);
  ctx.fillStyle = 'rgba(90,70,40,0.2)'; ctx.fillRect(0, h / 2 - 1, w, 2);
  grain(ctx, w, h, rng, 3800, 0.1, true);
  vignette(ctx, w, h, 0.3);
}

function paintMarbleFloor(ctx, w, h, rng) {
  ctx.fillStyle = '#4e4c44'; ctx.fillRect(0, 0, w, h);
  const n = 2, s = w / n, grout = 7;
  for (let rI = 0; rI < n; rI++) {
    for (let cI = 0; cI < n; cI++) {
      const x = cI * s, y = rI * s;
      const checker = (rI + cI) % 2 === 0;
      ctx.fillStyle = checker ? '#cfc4a8' : '#5d6a5e';
      ctx.fillRect(x + grout / 2, y + grout / 2, s - grout, s - grout);
      const g = ctx.createRadialGradient(x + s / 2, y + s / 2, 16, x + s / 2, y + s / 2, s * 0.7);
      g.addColorStop(0, 'rgba(255,250,232,0.16)');
      g.addColorStop(1, 'rgba(8,10,8,0.3)');
      ctx.fillStyle = g; ctx.fillRect(x + grout / 2, y + grout / 2, s - grout, s - grout);
      // marble veining: thin wandering walks clipped to the tile
      ctx.save();
      ctx.beginPath(); ctx.rect(x + grout / 2, y + grout / 2, s - grout, s - grout); ctx.clip();
      for (let v = 0; v < 9; v++) {
        crack(ctx, x + rng() * s, y + rng() * s, rr(rng, 90, 240), rng,
          checker ? 'rgba(110,104,88,0.5)' : 'rgba(206,214,196,0.4)', rr(rng, 0.8, 1.8));
      }
      blotches(ctx, w, h, rng, 4, ['rgba(70,60,40,A)'], 30, 110, 0.24);
      ctx.restore();
    }
  }
  ctx.fillStyle = 'rgba(22,21,17,0.9)';
  ctx.fillRect(w / 2 - grout / 2, 0, grout, h);
  ctx.fillRect(0, h / 2 - grout / 2, w, grout);
  // one long structural crack crossing tiles
  crack(ctx, w * 0.08, h * 0.2, 520, rng, 'rgba(20,18,14,0.8)', 2);
  crack(ctx, w * 0.9, h * 0.86, 380, rng, 'rgba(20,18,14,0.7)', 1.7);
  blotches(ctx, w, h, rng, 20, ['rgba(26,24,18,A)', 'rgba(150,140,112,A)'], 30, 130, 0.34);
  grain(ctx, w, h, rng, 4400, 0.13, true);
}

function paintTiles(ctx, w, h, rng) {
  ctx.fillStyle = '#3d3a32'; ctx.fillRect(0, 0, w, h); // grimy grout
  const n = 6, s = w / n, grout = 5;
  for (let rI = 0; rI < n; rI++) {
    for (let cI = 0; cI < n; cI++) {
      const x = cI * s, y = rI * s;
      // bottle-green field tiles, occasional cream accent, some replacements
      let base = pick(rng, ['#26503c', '#1f4634', '#2a5640', '#234a38']);
      if ((rI + cI) % 7 === 3) base = '#c9b98f';
      if (rng() < 0.05) base = '#7d8b7a'; // mismatched repair tile
      ctx.fillStyle = base;
      ctx.fillRect(x + grout / 2, y + grout / 2, s - grout, s - grout);
      // glaze sheen diagonal
      const g = ctx.createLinearGradient(x, y, x + s, y + s);
      g.addColorStop(0, 'rgba(255,255,246,0.20)');
      g.addColorStop(0.45, 'rgba(255,255,246,0.02)');
      g.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = g; ctx.fillRect(x + grout / 2, y + grout / 2, s - grout, s - grout);
      ctx.strokeStyle = 'rgba(240,238,220,0.18)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(x + grout / 2 + 2, y + grout / 2 + 2, s - grout - 4, s - grout - 4);
      if (rng() < 0.12) { // crazing
        for (let k = 0; k < 3; k++) {
          crack(ctx, x + rng() * s, y + rng() * s, rr(rng, 26, 70), rng,
            'rgba(12,20,15,0.55)', 0.9);
        }
      }
      if (rng() < 0.08) { // chipped corner showing biscuit
        peelPatch(ctx, x + pick(rng, [4, s - 4]), y + pick(rng, [4, s - 4]), rr(rng, 7, 15), rng,
          '#a08b6c', 'rgba(30,26,18,0.7)');
      }
    }
  }
  streaks(ctx, w, rng, 26, 0, h * 0.2, h * 0.85, 'rgba(16,24,18,A)', 0.42, 8);
  blotches(ctx, w, h, rng, 18, ['rgba(20,28,20,A)', 'rgba(150,140,104,A)'], 30, 120, 0.3);
  blotches(ctx, w, h, rng, 16, ['rgba(18,28,20,A)'], 40, 150, 0.36);
  grain(ctx, w, h, rng, 4200, 0.13, true);
}

function paintBallast(ctx, w, h, rng, rctx) {
  ctx.fillStyle = '#16140f'; ctx.fillRect(0, 0, w, h);
  if (rctx) { rctx.fillStyle = '#3c3c3c'; rctx.fillRect(0, 0, w, h); } // wet gaps shine
  const tones = ['#403d37', '#4c4840', '#322f2a', '#575046', '#28261f', '#4a443a', '#3a4038'];
  // layered angular stones, small first then large on top
  for (let layer = 0; layer < 3; layer++) {
    const count = [520, 340, 190][layer];
    const rMin = [7, 13, 20][layer], rMax = [15, 26, 40][layer];
    for (let i = 0; i < count; i++) {
      const x = rng() * w, y = rng() * h, r = rr(rng, rMin, rMax);
      const pts = 6 + Math.floor(rng() * 3);
      ctx.beginPath();
      for (let p = 0; p <= pts; p++) {
        const a = (p / pts) * Math.PI * 2 + rng() * 0.4;
        const rad = r * rr(rng, 0.62, 1.05);
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad * 0.82;
        if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = pick(rng, tones); ctx.fill();
      ctx.strokeStyle = 'rgba(5,5,4,0.85)'; ctx.lineWidth = 2; ctx.stroke();
      // lit top facet
      ctx.fillStyle = `rgba(214,206,188,${rr(rng, 0.1, 0.3)})`;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.55, y - r * 0.1);
      ctx.lineTo(x - r * 0.1, y - r * 0.62);
      ctx.lineTo(x + r * 0.5, y - r * 0.28);
      ctx.lineTo(x + r * 0.1, y + r * 0.08);
      ctx.closePath(); ctx.fill();
    }
  }
  // coal dust, oil, scattered litter-dark patches, damp sheen low
  blotches(ctx, w, h, rng, 30, ['rgba(6,6,5,A)', 'rgba(70,58,40,A)'], 34, 150, 0.5);
  // standing water between the stones: dark blue-black, mirror-smooth
  for (let i = 0; i < 7; i++) {
    const x = rng() * w, y = rng() * h, r = rr(rng, 36, 100);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(12,17,22,0.8)'); g.addColorStop(1, 'rgba(12,17,22,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, rng() * 0.8, 0, Math.PI * 2); ctx.fill();
    if (rctx) {
      const rg = rctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(6,6,6,0.95)'); rg.addColorStop(1, 'rgba(6,6,6,0)');
      rctx.fillStyle = rg;
      rctx.beginPath(); rctx.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2); rctx.fill();
    }
  }
  // weed tufts forcing through the ballast
  for (let i = 0; i < 260; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.strokeStyle = `rgba(${pick(rng, ['52,84,40', '38,66,34', '86,104,52'])},${rr(rng, 0.35, 0.8)})`;
    ctx.lineWidth = rr(rng, 1, 2);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rr(rng, -6, 6), y - rr(rng, 6, 14), x + rr(rng, -11, 11), y - rr(rng, 10, 22));
    ctx.stroke();
  }
  for (let i = 0; i < 90; i++) { // glints of wet stone
    ctx.fillStyle = `rgba(190,205,215,${rr(rng, 0.1, 0.4)})`;
    ctx.fillRect(rng() * w, rng() * h, rr(rng, 1, 3.4), 1.4);
  }
  grain(ctx, w, h, rng, 5200, 0.17, true);
  if (rctx) { // stone tops stay rough, only the wet film between them shines
    blotches(rctx, w, h, rng, 40, ['rgba(200,200,200,A)'], 18, 70, 0.5);
    grain(rctx, w, h, rng, 2400, 0.22, true);
  }
}

function paintRoofTiles(ctx, w, h, rng) {
  ctx.fillStyle = '#33231c'; ctx.fillRect(0, 0, w, h);
  const tw = 64, th = 72;
  const tones = ['#7a4030', '#86482f', '#6e382a', '#8f5136', '#5f3125'];
  let row = 0;
  for (let y = -th; y < h + th; y += th * 0.78, row++) {
    const off = row % 2 ? -tw / 2 : 0;
    for (let x = off - tw; x < w + tw; x += tw) {
      // curved (mangalore-ish) tile: cylinder shading across its width
      for (let sx = 0; sx < tw; sx += 3) {
        const s = Math.sin((sx / tw) * Math.PI);
        ctx.fillStyle = pick(rng, tones);
        ctx.globalAlpha = 0.55 + s * 0.45;
        ctx.fillRect(x + sx, y, 3, th);
      }
      ctx.globalAlpha = 1;
      // bottom lip shadow + highlight
      ctx.fillStyle = 'rgba(14,7,4,0.8)'; ctx.fillRect(x, y + th - 7, tw, 7);
      ctx.fillStyle = 'rgba(255,214,176,0.16)'; ctx.fillRect(x + 3, y + th - 11, tw - 6, 3);
      ctx.fillStyle = 'rgba(14,7,4,0.55)'; ctx.fillRect(x, y, 2.4, th);
      if (rng() < 0.1) { // cracked / slipped tile
        crack(ctx, x + tw * rng(), y + 6, th * 0.9, rng, 'rgba(18,9,5,0.85)', 1.8);
      }
      if (rng() < 0.16) { // moss cushion
        const mx = x + tw * rng(), my = y + th * rr(rng, 0.5, 0.95);
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, rr(rng, 12, 30));
        g.addColorStop(0, 'rgba(56,84,40,0.75)'); g.addColorStop(1, 'rgba(56,84,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, 30, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  streaks(ctx, w, rng, 30, 0, h * 0.3, h, 'rgba(16,12,8,A)', 0.4, 8);
  blotches(ctx, w, h, rng, 22, ['rgba(20,16,10,A)', 'rgba(52,76,40,A)'], 36, 150, 0.36);
  grain(ctx, w, h, rng, 4800, 0.16, true);
}

// ---- posters: faded hand-painted, torn, sun-bleached. No real brands. ----
function posterAgeing(ctx, w, h, rng, bg) {
  // sun-bleach: pale wash stronger at top, ghost rectangle where another
  // poster once covered part of this one
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(246,238,210,0.34)');
  g.addColorStop(0.6, 'rgba(246,238,210,0.08)');
  g.addColorStop(1, 'rgba(60,44,24,0.22)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(250,244,222,0.13)';
  ctx.fillRect(w * 0.52, h * 0.06, w * 0.44, h * 0.4);
  streaks(ctx, w, rng, 20, 0, h * 0.2, h * 0.9, 'rgba(84,64,36,A)', 0.3, 7);
  waterStain(ctx, w * 0.85, h * 0.9, 110, rng, 0.36);
  // fold lines + paste wrinkles
  ctx.fillStyle = 'rgba(70,52,30,0.3)';
  ctx.fillRect(w / 2 - 1, 0, 2, h); ctx.fillRect(0, h * 0.34, w, 2);
  ctx.fillStyle = 'rgba(255,250,230,0.22)';
  ctx.fillRect(w / 2 + 1, 0, 2, h);
  for (let i = 0; i < 12; i++) {
    ctx.strokeStyle = `rgba(90,70,44,${rr(rng, 0.12, 0.3)})`;
    ctx.lineWidth = rr(rng, 1, 2.6);
    ctx.beginPath();
    const x = rng() * w, y = rng() * h;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rr(rng, -60, 60), y + rr(rng, -30, 30), x + rr(rng, -120, 120), y + rr(rng, -50, 50));
    ctx.stroke();
  }
  // torn corners / missing chunks showing wall behind (pale render)
  const tears = [[0, 0, 1, 1], [w, 0, -1, 1], [w, h, -1, -1], [0, h, 1, -1]];
  for (const [cx, cy, dx, dy] of tears) {
    if (rng() < 0.25) continue;
    const tw2 = rr(rng, 40, 130), th2 = rr(rng, 34, 110);
    ctx.beginPath(); ctx.moveTo(cx, cy);
    let px = cx + dx * tw2, py = cy;
    ctx.lineTo(px, py);
    for (let i = 1; i <= 5; i++) {
      px = cx + dx * tw2 * (1 - i / 5) + rr(rng, -9, 9);
      py = cy + dy * th2 * (i / 5) + rr(rng, -9, 9);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(cx, cy + dy * th2); ctx.closePath();
    ctx.fillStyle = '#b8a888'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,232,208,0.85)'; ctx.lineWidth = 2.4; ctx.stroke();
  }
  // curled bottom edge shadow
  const cg = ctx.createLinearGradient(0, h - 46, 0, h);
  cg.addColorStop(0, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(20,14,8,0.5)');
  ctx.fillStyle = cg; ctx.fillRect(0, h - 46, w, 46);
  grain(ctx, w, h, rng, 4600, 0.14, true);
  vignette(ctx, w, h, 0.3);
  void bg;
}

function paintPosterA(ctx, w, h, rng) { // CHAI
  ctx.fillStyle = '#e0cfa2'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = OXIDE; ctx.fillRect(0, 0, w, 26); ctx.fillRect(0, h - 26, w, 26);
  // rising sun disc
  ctx.fillStyle = '#c05a28';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.36, 128, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d87c34';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.36, 100, 0, Math.PI * 2); ctx.fill();
  // kulhad cup silhouette with steam curls
  ctx.fillStyle = '#4a2417';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 62, h * 0.36 - 34);
  ctx.lineTo(w / 2 + 62, h * 0.36 - 34);
  ctx.lineTo(w / 2 + 38, h * 0.36 + 66);
  ctx.lineTo(w / 2 - 38, h * 0.36 + 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8d9b4'; ctx.fillRect(w / 2 - 62, h * 0.36 - 42, 124, 12); // tea surface
  ctx.strokeStyle = 'rgba(74,36,23,0.85)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (const dx of [-34, 0, 34]) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + dx, h * 0.36 - 58);
    ctx.bezierCurveTo(w / 2 + dx - 22, h * 0.36 - 92, w / 2 + dx + 22, h * 0.36 - 118, w / 2 + dx, h * 0.36 - 150);
    ctx.stroke();
  }
  paintedText(ctx, 'CHAI', w / 2, h * 0.64, 132, OXIDE, rng, '#e0cfa2', { spacing: 14, wear: 0.7 });
  paintedText(ctx, 'चाय', w / 2, h * 0.64 + 92, 58, GREEN, rng, '#e0cfa2', { wear: 0.6 });
  paintedText(ctx, 'GARMA GARAM · PLATFORM No. 1', w / 2, h * 0.88, 30, '#4a3a22', rng, '#e0cfa2', { spacing: 3 });
  paintedText(ctx, 'OPEN ALL NIGHT', w / 2, h * 0.88 + 42, 25, '#4a3a22', rng, '#e0cfa2', { spacing: 6 });
  posterAgeing(ctx, w, h, rng);
}

function paintPosterB(ctx, w, h, rng) { // CINEMA
  ctx.fillStyle = '#1e4038'; ctx.fillRect(0, 0, w, h);
  // cream moon + stars
  ctx.fillStyle = CREAM_LIGHT;
  ctx.beginPath(); ctx.arc(w * 0.72, h * 0.2, 62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1e4038';
  ctx.beginPath(); ctx.arc(w * 0.72 + 34, h * 0.2 - 18, 54, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(240,230,196,${rr(rng, 0.3, 0.95)})`;
    const sx = rng() * w, sy = rng() * h * 0.44, sr = rr(rng, 1, 3.2);
    ctx.fillRect(sx - sr, sy, sr * 2, 1.6); ctx.fillRect(sx, sy - sr, 1.6, sr * 2);
  }
  // hill + train silhouette crossing a viaduct
  ctx.fillStyle = '#12261f';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  ctx.quadraticCurveTo(w * 0.3, h * 0.4, w * 0.58, h * 0.5);
  ctx.quadraticCurveTo(w * 0.82, h * 0.58, w, h * 0.52);
  ctx.lineTo(w, h * 0.62); ctx.lineTo(0, h * 0.62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0b1a14';
  ctx.fillRect(0, h * 0.475, w, 7); // track bed
  for (let x = 26; x < w; x += 74) ctx.fillRect(x, h * 0.485, 13, h * 0.1); // viaduct piers
  // little train with lit windows
  const ty = h * 0.475;
  ctx.fillStyle = '#0b1a14';
  ctx.fillRect(w * 0.16, ty - 44, 250, 40);
  ctx.fillRect(w * 0.16 + 250, ty - 34, 56, 30);
  ctx.beginPath(); ctx.arc(w * 0.16 + 40, ty - 2, 11, 0, Math.PI * 2); ctx.arc(w * 0.16 + 210, ty - 2, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = AMBER;
  for (let i = 0; i < 6; i++) ctx.fillRect(w * 0.16 + 18 + i * 40, ty - 34, 22, 20);
  ctx.beginPath(); ctx.arc(w * 0.16 + 316, ty - 20, 7, 0, Math.PI * 2); ctx.fill(); // headlamp
  paintedText(ctx, 'CINEMA', w / 2, h * 0.72, fitPx(ctx, 'CINEMA', 118, w - 60), CREAM_LIGHT, rng, '#1e4038', { spacing: 8, wear: 0.7 });
  paintedText(ctx, 'सिनेमा', w / 2, h * 0.72 + 84, 52, AMBER, rng, '#1e4038', { wear: 0.6 });
  paintedText(ctx, 'ONE SHOW · EVERY NIGHT', w / 2, h * 0.9, 29, CREAM, rng, '#1e4038', { spacing: 4 });
  // a later hand has scrawled over the promise
  ctx.save();
  ctx.translate(w / 2, h * 0.9 + 40); ctx.rotate(-0.03);
  paintedText(ctx, 'LAST SHOW WAS YEARS AGO', 0, 0, 24, 'rgba(196,64,44,0.9)', rng, '#1e4038', { spacing: 2, wear: 0.25 });
  ctx.restore();
  posterAgeing(ctx, w, h, rng);
}

function paintPosterC(ctx, w, h, rng) { // VOTE
  ctx.fillStyle = '#e4d6ae'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#b4552a'; ctx.fillRect(0, 0, w, h * 0.16);
  ctx.fillStyle = GREEN; ctx.fillRect(0, h * 0.84, w, h * 0.16);
  paintedText(ctx, 'मतदान', w / 2, h * 0.085, 56, CREAM_LIGHT, rng, '#b4552a', { wear: 0.5 });
  // ballot box with a paper going in, bold flat shapes
  const bx = w / 2 - 108, by = h * 0.4;
  ctx.fillStyle = '#f2e8cc';
  ctx.save();
  ctx.translate(w / 2, by - 66); ctx.rotate(-0.05);
  ctx.fillRect(-56, -78, 112, 92);
  ctx.strokeStyle = 'rgba(74,58,34,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(-56, -78, 112, 92);
  // tick on the ballot
  ctx.strokeStyle = OXIDE; ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-34, -34); ctx.lineTo(-10, -8); ctx.lineTo(38, -58); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = GREEN; ctx.fillRect(bx, by, 216, 150);
  ctx.fillStyle = '#12261a'; ctx.fillRect(bx - 12, by - 16, 240, 22); // lid
  ctx.fillStyle = '#0a140e'; ctx.fillRect(w / 2 - 62, by - 13, 124, 8); // slot
  ctx.strokeStyle = CREAM; ctx.lineWidth = 4; ctx.strokeRect(bx + 16, by + 22, 184, 106);
  paintedText(ctx, 'VOTE', w / 2, h * 0.72, 128, OXIDE, rng, '#e4d6ae', { spacing: 16, wear: 0.7 });
  paintedText(ctx, 'YOUR VOICE · YOUR STATION', w / 2, h * 0.92, 30, CREAM_LIGHT, rng, GREEN, { spacing: 3, wear: 0.5 });
  posterAgeing(ctx, w, h, rng);
}

function paintDepartureBoard(ctx, w, h, rng) {
  ctx.fillStyle = '#101210'; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 30, ['rgba(40,46,40,A)', 'rgba(8,9,8,A)', 'rgba(64,58,42,A)'], 50, 220, 0.4);
  // painted frame: double cream rule, worn
  ctx.strokeStyle = 'rgba(216,201,163,0.9)'; ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = 'rgba(216,201,163,0.45)'; ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, w - 68, h - 68);
  // header
  paintedText(ctx, 'DEPARTURES', w / 2 - 120, 82, 62, CREAM_LIGHT, rng, '#101210', { spacing: 10, wear: 0.45 });
  paintedText(ctx, 'प्रस्थान', w / 2 + 268, 84, 48, AMBER, rng, '#101210', { wear: 0.45 });
  ctx.fillStyle = 'rgba(216,201,163,0.75)'; ctx.fillRect(52, 126, w - 104, 3);
  // column heads
  paintedText(ctx, 'TIME', 128, 156, 30, '#9db3a2', rng, '#101210', { spacing: 5 });
  paintedText(ctx, 'TRAIN', 392, 156, 30, '#9db3a2', rng, '#101210', { spacing: 5 });
  paintedText(ctx, 'PLATFORM', 700, 156, 30, '#9db3a2', rng, '#101210', { spacing: 5 });
  paintedText(ctx, 'STATUS', 902, 156, 30, '#9db3a2', rng, '#101210', { spacing: 5 });

  const rows = [
    ['21:40', 'NIGHT MAIL', '2', 'CANCELLED'],
    ['22:15', 'RIVER EXPRESS', '1', 'CANCELLED'],
    ['23:05', 'CAPITAL FAST', '2', 'CANCELLED'],
    ['00:30', 'HILL PASSENGER', '3', 'CANCELLED'],
    ['01:50', 'GOODS SPECIAL', '—', 'CANCELLED'],
    ['02:45', 'DAWN PASSENGER', '1', 'CANCELLED'],
    ['3:17', 'LOCAL', '1', 'ON TIME'],
  ];
  const rowH = 58, y0 = 204;
  rows.forEach((row, i) => {
    const y = y0 + i * rowH;
    const isLocal = i === rows.length - 1;
    if (isLocal) {
      // the one untouched row sits in a faint amber wash, as if lit
      const g = ctx.createLinearGradient(44, 0, w - 44, 0);
      g.addColorStop(0, 'rgba(232,163,61,0)');
      g.addColorStop(0.5, 'rgba(232,163,61,0.16)');
      g.addColorStop(1, 'rgba(232,163,61,0)');
      ctx.fillStyle = g; ctx.fillRect(44, y - 27, w - 88, 54);
    }
    const fg = isLocal ? '#f4e3b2' : 'rgba(206,196,168,0.82)';
    const px = isLocal ? 44 : 38;
    // left-aligned columns via paintedText centred on column anchors
    const cols = [
      [row[0], 128], [row[1], 392], [row[2], 700],
    ];
    for (const [txt, cx] of cols) {
      paintedText(ctx, txt, cx, y, px, fg, rng, '#101210', { spacing: 3, wear: isLocal ? 0.12 : 0.55 });
    }
    paintedText(ctx, row[3], 902, y, isLocal ? 40 : 34,
      isLocal ? AMBER : '#c14a34', rng, '#101210', { spacing: 3, wear: isLocal ? 0.1 : 0.4 });
    if (!isLocal) {
      // struck through by a later, angrier hand
      ctx.strokeStyle = 'rgba(193,74,52,0.88)';
      ctx.lineWidth = rr(rng, 4, 6.5); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(64, y + rr(rng, -3, 3));
      ctx.lineTo(w - 64, y + rr(rng, -7, 1));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(193,74,52,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(70, y + 7); ctx.lineTo(w - 90, y + 2); ctx.stroke();
    }
    // row rule
    ctx.fillStyle = 'rgba(216,201,163,0.16)';
    ctx.fillRect(52, y + rowH / 2 - 2, w - 104, 1.6);
  });
  // chalk/paint smudges, drip streaks, soot
  streaks(ctx, w, rng, 24, 0, h * 0.2, h * 0.9, 'rgba(6,7,6,A)', 0.45, 10);
  blotches(ctx, w, h, rng, 14, ['rgba(216,201,163,A)'], 20, 80, 0.07);
  grain(ctx, w, h, rng, 7000, 0.13, true);
  vignette(ctx, w, h, 0.34);
}

function paintStationSign(ctx, w, h, rng) {
  // Wide name-board banner (main.js hangs it on a ~8:1 plane).
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, GREEN_LIGHT); g.addColorStop(0.5, GREEN); g.addColorStop(1, '#12261a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 26, ['rgba(10,26,17,A)', 'rgba(58,96,70,A)'], 40, 200, 0.4);
  // double cream border
  const b1 = Math.max(7, h * 0.07), b2 = Math.max(14, h * 0.14);
  ctx.strokeStyle = 'rgba(233,220,186,0.95)'; ctx.lineWidth = Math.max(3.5, h * 0.04);
  ctx.strokeRect(b1, b1, w - b1 * 2, h - b1 * 2);
  ctx.strokeStyle = 'rgba(233,220,186,0.55)'; ctx.lineWidth = 2;
  ctx.strokeRect(b2, b2, w - b2 * 2, h - b2 * 2);
  const title = 'BHAIRAVPUR JUNCTION';
  const px = fitPx(ctx, title, h * 0.52, w - 150, 700, 0.05);
  paintedText(ctx, title, w / 2, h * 0.36, px, CREAM_LIGHT, rng, GREEN, { spacing: px * 0.05, wear: 0.5 });
  paintedText(ctx, 'भैरवपुर जंक्शन', w / 2 - w * 0.11, h * 0.78, h * 0.27, CREAM, rng, GREEN, { wear: 0.5 });
  paintedText(ctx, 'EST. 1911', w / 2 + w * 0.24, h * 0.79, h * 0.22, AMBER, rng, GREEN, { spacing: 4, wear: 0.5 });
  // small oxide diamonds flanking the sub-line
  for (const dx of [-w * 0.3, w * 0.37]) {
    ctx.save();
    ctx.translate(w / 2 + dx, h * 0.78); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = OXIDE;
    const ds = Math.max(6, h * 0.07);
    ctx.fillRect(-ds / 2, -ds / 2, ds, ds);
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    peelPatch(ctx, rng() * w, rng() * h, rr(rng, 6, Math.max(10, h * 0.16)), rng,
      pick(rng, ['#c9b98f', '#6e3a1e', '#8d8271']), 'rgba(8,20,13,0.8)');
  }
  streaks(ctx, w, rng, 26, 0, h * 0.3, h, 'rgba(8,16,11,A)', 0.42, 8);
  scratches(ctx, w, h, rng, 16, 'rgba(216,201,163,A)', 0.35);
  bolts(ctx, w, h, rng, Math.max(24, h * 0.24), Math.max(4.5, h * 0.045));
  grain(ctx, w, h, rng, 5600, 0.14, true);
  vignette(ctx, w, h, 0.26);
}

function paintClockFace(ctx, w, h, rng) {
  ctx.fillStyle = '#141a16'; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 18, ['rgba(29,59,42,A)', 'rgba(6,8,6,A)'], 40, 160, 0.45);
  const cx = w / 2, cy = h / 2, R = w * 0.46;
  // outer iron rim with rust
  let g = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.4, R * 0.2, cx, cy, R);
  g.addColorStop(0, '#4c4a42'); g.addColorStop(0.82, '#2c2a26'); g.addColorStop(1, '#171512');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    ctx.fillStyle = `rgba(138,72,32,${rr(rng, 0.25, 0.7)})`;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * rr(rng, 0.9, 0.99), cy + Math.sin(a) * R * rr(rng, 0.9, 0.99),
      rr(rng, 3, 12), 0, Math.PI * 2);
    ctx.fill();
  }
  // aged cream dial
  g = ctx.createRadialGradient(cx, cy, 10, cx, cy, R * 0.88);
  g.addColorStop(0, '#e9dcba'); g.addColorStop(0.8, '#d8c9a3'); g.addColorStop(1, '#b3a37e');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2); ctx.fill();
  waterStain(ctx, cx - R * 0.42, cy + R * 0.4, R * 0.42, rng, 0.28);
  waterStain(ctx, cx + R * 0.5, cy - R * 0.46, R * 0.3, rng, 0.22);
  // minute ticks
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    const r1 = R * (big ? 0.76 : 0.805), r2 = R * 0.845;
    ctx.strokeStyle = big ? 'rgba(24,22,18,0.95)' : 'rgba(24,22,18,0.55)';
    ctx.lineWidth = big ? 5 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
    ctx.lineTo(cx + Math.sin(a) * r2, cy - Math.cos(a) * r2);
    ctx.stroke();
  }
  // numerals
  ctx.fillStyle = '#1d1b16';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2;
    const nx = cx + Math.sin(a) * R * 0.64, ny = cy - Math.cos(a) * R * 0.64;
    ctx.font = `700 ${n >= 10 ? 40 : 46}px Georgia, 'Times New Roman', serif`;
    ctx.globalAlpha = rr(rng, 0.82, 1);
    ctx.fillText(String(n), nx + rr(rng, -1, 1), ny + rr(rng, -1, 1));
  }
  ctx.globalAlpha = 1;
  paintedText(ctx, 'BHAIRAVPUR', cx, cy - R * 0.34, 25, '#4a3d28', rng, '#d8c9a3', { spacing: 5, wear: 0.5 });
  paintedText(ctx, 'EST. 1911', cx, cy + R * 0.36, 21, '#4a3d28', rng, '#d8c9a3', { spacing: 4, wear: 0.5 });
  // hands painted at 3:17 — hour just past III, minute on XVII minutes
  function hand(angle, len, width, tail, color) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-width / 2, tail);
    ctx.lineTo(-width * 0.28, -len * 0.82);
    ctx.lineTo(0, -len);
    ctx.lineTo(width * 0.28, -len * 0.82);
    ctx.lineTo(width / 2, tail);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const minuteAngle = (17 / 60) * Math.PI * 2;
  const hourAngle = ((3 + 17 / 60) / 12) * Math.PI * 2;
  hand(hourAngle, R * 0.5, 21, R * 0.12, '#191713');
  hand(minuteAngle, R * 0.74, 15, R * 0.16, '#191713');
  // thin oxide-red second hand, stopped pointing down-left
  hand(Math.PI * 0.78, R * 0.8, 4.5, R * 0.22, OXIDE);
  // centre pin
  ctx.fillStyle = '#2c2a26';
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = OXIDE;
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  // cracked glass: impact star upper-right + long streaks
  const ix = cx + R * 0.44, iy = cy - R * 0.5;
  ctx.strokeStyle = 'rgba(245,248,250,0.75)'; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rr(rng, -0.2, 0.2);
    ctx.lineWidth = rr(rng, 1, 2.4);
    ctx.beginPath(); ctx.moveTo(ix, iy);
    let px2 = ix, py2 = iy;
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      px2 += Math.cos(a + rr(rng, -0.24, 0.24)) * rr(rng, 16, 44);
      py2 += Math.sin(a + rr(rng, -0.24, 0.24)) * rr(rng, 16, 44);
      ctx.lineTo(px2, py2);
    }
    ctx.stroke();
  }
  for (const rI of [26, 52, 86]) { // concentric fracture arcs
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(ix, iy, rI, rng() * 2, rng() * 2 + rr(rng, 1.6, 3.4)); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(245,248,250,0.4)';
  for (let i = 0; i < 5; i++) { // long glass streaks / scratches
    ctx.lineWidth = rr(rng, 1, 2.6);
    ctx.beginPath();
    const sx = cx + rr(rng, -R * 0.7, R * 0.7), sy = cy + rr(rng, -R * 0.7, R * 0.2);
    ctx.moveTo(sx, sy); ctx.lineTo(sx + rr(rng, -50, 90), sy + rr(rng, 70, 190));
    ctx.stroke();
  }
  // glass sheen wedge
  ctx.fillStyle = 'rgba(230,240,244,0.07)';
  ctx.beginPath();
  ctx.moveTo(cx - R * 0.8, cy + R * 0.5);
  ctx.lineTo(cx - R * 0.1, cy - R * 0.85);
  ctx.lineTo(cx + R * 0.34, cy - R * 0.85);
  ctx.lineTo(cx - R * 0.34, cy + R * 0.5);
  ctx.closePath(); ctx.fill();
  grain(ctx, w, h, rng, 4200, 0.12, true);
  vignette(ctx, w, h, 0.36);
}

function paintTrainSide(ctx, w, h, rng) {
  // Tiles horizontally: bands run edge-to-edge, one door centred,
  // three windows each side, nothing important cut at the seam.
  ctx.fillStyle = '#2a2723'; ctx.fillRect(0, 0, w, h);
  // roof band
  const rg = ctx.createLinearGradient(0, 0, 0, 54);
  rg.addColorStop(0, '#171512'); rg.addColorStop(1, '#3d3a34');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = 'rgba(216,201,163,0.35)'; ctx.fillRect(0, 54, w, 3);
  // cream upper body
  const cg = ctx.createLinearGradient(0, 57, 0, 300);
  cg.addColorStop(0, '#d9c9a4'); cg.addColorStop(1, '#b8a67f');
  ctx.fillStyle = cg; ctx.fillRect(0, 57, w, 243);
  // maroon lower band with oxide waist stripe
  ctx.fillStyle = OXIDE; ctx.fillRect(0, 300, w, 14);
  const mg = ctx.createLinearGradient(0, 314, 0, 452);
  mg.addColorStop(0, '#6b2a26'); mg.addColorStop(1, MAROON);
  ctx.fillStyle = mg; ctx.fillRect(0, 314, w, 138);
  ctx.fillStyle = 'rgba(233,220,186,0.8)'; ctx.fillRect(0, 448, w, 5);
  // underframe shadow
  const ug = ctx.createLinearGradient(0, 453, 0, h);
  ug.addColorStop(0, '#24211d'); ug.addColorStop(1, '#0c0b0a');
  ctx.fillStyle = ug; ctx.fillRect(0, 453, w, h - 453);
  // panel rivet lines
  ctx.fillStyle = 'rgba(40,32,20,0.5)';
  for (let x = 8; x < w; x += 32) { ctx.fillRect(x, 66, 3, 3); ctx.fillRect(x, 288, 3, 3); }
  ctx.fillStyle = 'rgba(20,10,8,0.45)';
  for (let x = 8; x < w; x += 32) ctx.fillRect(x, 428, 3, 3);
  // vertical panel seams (symmetric so the seam at the tile edge reads clean)
  ctx.fillStyle = 'rgba(60,48,30,0.4)';
  for (const x of [0, 256, 768]) ctx.fillRect(x, 57, 3, 395);

  function coachWindow(x, lit, figure) {
    const ww = 118, wh = 132, y = 108;
    // recess + frame
    ctx.fillStyle = '#241d14'; ctx.fillRect(x - 7, y - 7, ww + 14, wh + 14);
    ctx.fillStyle = '#8a7a5c'; ctx.fillRect(x - 3, y - 3, ww + 6, wh + 6);
    if (lit) {
      const g = ctx.createRadialGradient(x + ww / 2, y + wh * 0.42, 8, x + ww / 2, y + wh / 2, ww * 0.85);
      g.addColorStop(0, '#ffd98c'); g.addColorStop(0.55, '#e8a33d'); g.addColorStop(1, '#8a5220');
      ctx.fillStyle = g; ctx.fillRect(x, y, ww, wh);
      // interior hint: luggage rack line + seat backs
      ctx.fillStyle = 'rgba(90,50,20,0.55)'; ctx.fillRect(x, y + 20, ww, 6);
      ctx.fillStyle = 'rgba(70,36,18,0.7)';
      ctx.fillRect(x + 6, y + wh - 34, 44, 34); ctx.fillRect(x + ww - 50, y + wh - 34, 44, 34);
      if (figure) { // one passenger who never got off
        ctx.fillStyle = 'rgba(30,18,10,0.82)';
        ctx.beginPath(); ctx.arc(x + ww * 0.68, y + wh * 0.46, 17, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + ww * 0.68 - 26, y + wh);
        ctx.quadraticCurveTo(x + ww * 0.68 - 24, y + wh * 0.6, x + ww * 0.68, y + wh * 0.58);
        ctx.quadraticCurveTo(x + ww * 0.68 + 24, y + wh * 0.6, x + ww * 0.68 + 26, y + wh);
        ctx.closePath(); ctx.fill();
      }
    } else {
      const g = ctx.createLinearGradient(x, y, x + ww, y + wh);
      g.addColorStop(0, '#232a2c'); g.addColorStop(0.5, '#12161a'); g.addColorStop(1, '#1c2226');
      ctx.fillStyle = g; ctx.fillRect(x, y, ww, wh);
      ctx.fillStyle = 'rgba(190,205,215,0.10)'; // moon sheen
      ctx.beginPath();
      ctx.moveTo(x + 12, y + wh); ctx.lineTo(x + 52, y); ctx.lineTo(x + 84, y); ctx.lineTo(x + 44, y + wh);
      ctx.closePath(); ctx.fill();
    }
    // bars
    ctx.fillStyle = 'rgba(18,16,13,0.92)';
    for (let i = 1; i <= 3; i++) ctx.fillRect(x + (ww / 4) * i - 2.5, y, 5, wh);
    ctx.fillRect(x, y + wh / 2 - 2.5, ww, 5);
    // grime weep under sill
    const wg = ctx.createLinearGradient(0, y + wh + 7, 0, y + wh + 96);
    wg.addColorStop(0, 'rgba(52,40,24,0.55)'); wg.addColorStop(1, 'rgba(52,40,24,0)');
    ctx.fillStyle = wg; ctx.fillRect(x - 4, y + wh + 7, ww + 8, 96);
  }

  // windows: 3 left, 3 right of the central door — symmetric for tiling
  const winXs = [20, 152, 284, 622, 754, 886];
  const litFlags = [true, false, true, false, true, false];
  winXs.forEach((x, i) => coachWindow(x, litFlags[i], i === 4));

  // central double door, maroon with cream top panels + barred windows
  const dx = w / 2 - 74, dw = 148, dy = 84, dh = 368;
  ctx.fillStyle = '#1c1712'; ctx.fillRect(dx - 8, dy - 8, dw + 16, dh + 8);
  for (const side of [0, 1]) {
    const px2 = dx + side * (dw / 2);
    const dg = ctx.createLinearGradient(0, dy, 0, dy + dh);
    dg.addColorStop(0, '#cdbb92'); dg.addColorStop(0.58, '#b8a67f');
    dg.addColorStop(0.6, '#6b2a26'); dg.addColorStop(1, MAROON);
    ctx.fillStyle = dg; ctx.fillRect(px2 + 3, dy, dw / 2 - 6, dh);
    // door window (dark, one faintly lit)
    const wx = px2 + 14, wy = dy + 26, ww2 = dw / 2 - 28, wh2 = 104;
    ctx.fillStyle = '#241d14'; ctx.fillRect(wx - 4, wy - 4, ww2 + 8, wh2 + 8);
    const wg2 = ctx.createRadialGradient(wx + ww2 / 2, wy + wh2 / 2, 6, wx + ww2 / 2, wy + wh2 / 2, ww2);
    if (side === 0) { wg2.addColorStop(0, '#c98a3a'); wg2.addColorStop(1, '#5e3a16'); }
    else { wg2.addColorStop(0, '#1e2428'); wg2.addColorStop(1, '#0e1216'); }
    ctx.fillStyle = wg2; ctx.fillRect(wx, wy, ww2, wh2);
    ctx.fillStyle = 'rgba(18,16,13,0.92)';
    ctx.fillRect(wx + ww2 / 2 - 2.5, wy, 5, wh2);
    ctx.fillRect(wx, wy + wh2 / 2 - 2.5, ww2, 5);
    // recessed lower panel
    ctx.strokeStyle = 'rgba(20,10,8,0.65)'; ctx.lineWidth = 4;
    ctx.strokeRect(px2 + 14, dy + dh - 118, dw / 2 - 28, 92);
    ctx.strokeStyle = 'rgba(233,220,186,0.2)'; ctx.lineWidth = 2;
    ctx.strokeRect(px2 + 19, dy + dh - 113, dw / 2 - 38, 82);
  }
  ctx.fillStyle = 'rgba(10,8,6,0.9)'; ctx.fillRect(w / 2 - 2, dy, 4, dh); // centre gap
  // grab handles
  ctx.strokeStyle = '#3a352c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (const hx of [dx - 22, dx + dw + 22]) {
    ctx.beginPath(); ctx.moveTo(hx, dy + 150); ctx.lineTo(hx, dy + 262); ctx.stroke();
  }
  // coach number + lettering
  paintedText(ctx, '317', 128, 272, 40, OXIDE, rng, '#c9b98f', { spacing: 4, wear: 0.55 });
  paintedText(ctx, 'LOCAL', w - 128, 272, 36, OXIDE, rng, '#c9b98f', { spacing: 7, wear: 0.55 });
  paintedText(ctx, 'स्थानीय', w / 2, 272, 32, '#4a3a22', rng, '#c9b98f', { wear: 0.5 });
  paintedText(ctx, 'BHAIRAVPUR', 150, 392, 30, 'rgba(233,220,186,0.9)', rng, MAROON, { spacing: 5, wear: 0.6 });
  paintedText(ctx, 'SECOND CLASS', w - 160, 392, 27, 'rgba(233,220,186,0.85)', rng, MAROON, { spacing: 4, wear: 0.6 });
  // overall grime: streaks, soot, splash-back low, peeling
  streaks(ctx, w, rng, 44, 54, 90, 340, 'rgba(52,40,24,A)', 0.34, 9);
  blotches(ctx, w, h, rng, 30, ['rgba(30,24,16,A)', 'rgba(90,74,48,A)'], 40, 180, 0.36);
  for (let i = 0; i < 10; i++) {
    peelPatch(ctx, rng() * w, rr(rng, 70, 440), rr(rng, 8, 30), rng,
      pick(rng, ['#6e3a1e', '#8d8271', '#4a4238']), 'rgba(40,30,18,0.7)');
  }
  const splash = ctx.createLinearGradient(0, 380, 0, 453);
  splash.addColorStop(0, 'rgba(24,20,14,0)'); splash.addColorStop(1, 'rgba(24,20,14,0.62)');
  ctx.fillStyle = splash; ctx.fillRect(0, 380, w, 73);
  grain(ctx, w, h, rng, 8000, 0.14, true);
  // NOTE: no vignette — this texture must tile along the coach.
}

function paintWindowGlow(ctx, w, h, rng) {
  // warm interior seen through a barred station window
  const g = ctx.createRadialGradient(w * 0.44, h * 0.4, 30, w / 2, h / 2, w * 0.78);
  g.addColorStop(0, '#ffdf9e'); g.addColorStop(0.45, '#eda83e');
  g.addColorStop(0.8, '#9a5c1e'); g.addColorStop(1, '#5e3612');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // interior shapes: hanging lamp glow core, shelf line, stacked parcels
  const lamp = ctx.createRadialGradient(w * 0.44, h * 0.3, 2, w * 0.44, h * 0.3, 120);
  lamp.addColorStop(0, 'rgba(255,252,230,0.95)'); lamp.addColorStop(1, 'rgba(255,252,230,0)');
  ctx.fillStyle = lamp; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(80,44,16,0.5)'; ctx.fillRect(0, h * 0.62, w, 8);
  ctx.fillStyle = 'rgba(70,38,16,0.55)';
  ctx.fillRect(w * 0.06, h * 0.46, 74, h * 0.16);
  ctx.fillRect(w * 0.06 + 84, h * 0.5, 58, h * 0.12);
  ctx.fillRect(w * 0.62, h * 0.48, 66, h * 0.14);
  // curtain, drawn to one side, wavy hem
  ctx.fillStyle = 'rgba(94,35,32,0.88)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.3, 0);
  for (let y = 0; y <= h; y += 34) {
    ctx.lineTo(w * 0.3 - Math.abs(Math.sin(y * 0.03)) * 34 - (y / h) * 26, y);
  }
  ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,14,12,0.6)'; ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(14 + i * 26, 0);
    ctx.quadraticCurveTo(8 + i * 24, h / 2, 16 + i * 20, h);
    ctx.stroke();
  }
  // THE figure: faint, standing in the far corner, utterly still.
  // Kept translucent so it reads as a maybe — until the player looks twice.
  const fx = w * 0.8, fy = h * 0.97;
  ctx.fillStyle = 'rgba(26,14,8,0.42)';
  ctx.beginPath(); ctx.arc(fx, fy - h * 0.52, 30, 0, Math.PI * 2); ctx.fill(); // head
  ctx.beginPath();
  ctx.moveTo(fx - 46, fy);
  ctx.quadraticCurveTo(fx - 42, fy - h * 0.4, fx - 20, fy - h * 0.45);
  ctx.lineTo(fx + 20, fy - h * 0.45);
  ctx.quadraticCurveTo(fx + 42, fy - h * 0.4, fx + 46, fy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(26,14,8,0.30)'; // cap brim hint
  ctx.fillRect(fx - 34, fy - h * 0.52 - 26, 68, 9);
  // condensation + grime on glass
  streaks(ctx, w, rng, 30, 0, h * 0.2, h * 0.8, 'rgba(255,240,200,A)', 0.16, 5);
  blotches(ctx, w, h, rng, 16, ['rgba(60,34,12,A)'], 40, 150, 0.3);
  // frame + bars silhouette in front of the glow
  ctx.fillStyle = '#171310';
  ctx.fillRect(0, 0, w, 26); ctx.fillRect(0, h - 26, w, 26);
  ctx.fillRect(0, 0, 26, h); ctx.fillRect(w - 26, 0, 26, h);
  ctx.fillRect(w / 2 - 11, 0, 22, h);           // centre mullion
  ctx.fillRect(0, h * 0.34 - 8, w, 16);         // transom
  for (const bx of [w * 0.25, w * 0.75]) ctx.fillRect(bx - 6, 0, 12, h); // bars
  // worn green paint flecks on the frame
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = `rgba(42,82,64,${rr(rng, 0.2, 0.7)})`;
    const onH = rng() < 0.5;
    ctx.fillRect(onH ? rng() * w : pick(rng, [rng() * 26, w - rng() * 26, w / 2 + rr(rng, -11, 11)]),
      onH ? pick(rng, [rng() * 26, h - rng() * 26, h * 0.34 + rr(rng, -8, 8)]) : rng() * h,
      rr(rng, 1.5, 5), rr(rng, 1.5, 4));
  }
  grain(ctx, w, h, rng, 3600, 0.1, true);
  vignette(ctx, w, h, 0.4);
}

function paintDoorWood(ctx, w, h, rng) {
  // panelled door, bottle-green paint peeling back to bare wood
  woodBase(ctx, w, h, rng, ['#5e4630', '#685033', '#543e2a'], 170, false);
  // green paint coat over everything, uneven opacity
  ctx.fillStyle = 'rgba(29,59,42,0.92)'; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 30, ['rgba(58,96,70,A)', 'rgba(12,28,19,A)'], 40, 180, 0.42);
  for (let i = 0; i < 80; i++) { // vertical brush strokes
    ctx.fillStyle = `rgba(${rng() < 0.5 ? '70,110,84' : '8,22,14'},${rr(rng, 0.04, 0.12)})`;
    ctx.fillRect(rng() * w, 0, rr(rng, 3, 11), h);
  }
  // stiles & rails shading
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, 34, h); ctx.fillRect(w - 34, 0, 34, h);
  ctx.fillRect(0, h * 0.46, w, 40);
  ctx.fillStyle = 'rgba(220,230,200,0.1)';
  ctx.fillRect(34, 0, 3, h); ctx.fillRect(w - 37, 0, 3, h);
  // four recessed panels with bevel light/shadow
  const panels = [
    [64, 64, w - 128, h * 0.34],
    [64, h * 0.54, w - 128, h * 0.2],
    [64, h * 0.79, w - 128, h * 0.15],
  ];
  for (const [x, y, pw, ph] of panels) {
    ctx.fillStyle = 'rgba(10,22,15,0.85)'; ctx.fillRect(x, y, pw, ph);
    const pg = ctx.createLinearGradient(x, y, x + pw, y + ph);
    pg.addColorStop(0, 'rgba(58,96,70,0.9)'); pg.addColorStop(1, 'rgba(18,38,27,0.95)');
    ctx.fillStyle = pg; ctx.fillRect(x + 14, y + 14, pw - 28, ph - 28);
    ctx.strokeStyle = 'rgba(233,220,186,0.22)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 14, y + ph - 14); ctx.lineTo(x + 14, y + 14); ctx.lineTo(x + pw - 14, y + 14); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.moveTo(x + pw - 14, y + 14); ctx.lineTo(x + pw - 14, y + ph - 14); ctx.lineTo(x + 14, y + ph - 14); ctx.stroke();
    // inner moulding
    ctx.strokeStyle = 'rgba(10,24,16,0.7)'; ctx.lineWidth = 4;
    ctx.strokeRect(x + 34, y + 34, pw - 68, ph - 68);
  }
  // peeling paint revealing wood, worst at edges and kick zone
  for (let i = 0; i < 26; i++) {
    const edgeBias = rng() < 0.55;
    peelPatch(ctx,
      edgeBias ? pick(rng, [rr(rng, 0, 60), rr(rng, w - 60, w)]) : rng() * w,
      rr(rng, h * 0.1, h), rr(rng, 10, 44), rng,
      pick(rng, ['#6e5236', '#7d5f3e', '#543e2a']), 'rgba(10,24,16,0.85)');
  }
  scuffs(ctx, w, h, rng, 34, 0.78, 'rgba(216,201,163,A)');
  scratches(ctx, w, h, rng, 22, 'rgba(150,118,80,A)', 0.45);
  // iron handle plate + ring + keyhole (right side, mid height)
  const hx = w - 78, hy = h * 0.5;
  const hg = ctx.createLinearGradient(hx - 26, hy - 86, hx + 26, hy + 86);
  hg.addColorStop(0, '#4c463c'); hg.addColorStop(0.5, '#2c2822'); hg.addColorStop(1, '#171410');
  ctx.fillStyle = hg; ctx.fillRect(hx - 26, hy - 86, 52, 172);
  ctx.strokeStyle = 'rgba(210,200,170,0.3)'; ctx.lineWidth = 2;
  ctx.strokeRect(hx - 26, hy - 86, 52, 172);
  for (const [sx, sy] of [[hx - 15, hy - 72], [hx + 15, hy - 72], [hx - 15, hy + 72], [hx + 15, hy + 72]]) {
    ctx.fillStyle = '#100e0c';
    ctx.beginPath(); ctx.arc(sx, sy, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(160,90,44,0.5)'; ctx.fillRect(sx - 2, sy, 4, 16);
  }
  // ring handle hanging from a boss
  ctx.fillStyle = '#3a352c';
  ctx.beginPath(); ctx.arc(hx, hy - 34, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#241f19'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(hx, hy + 8, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(214,204,176,0.4)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(hx, hy + 8, 34, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
  // keyhole below the ring
  ctx.fillStyle = '#060505';
  ctx.beginPath(); ctx.arc(hx, hy + 62, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx - 4.6, hy + 64); ctx.lineTo(hx + 4.6, hy + 64); ctx.lineTo(hx + 2.6, hy + 82); ctx.lineTo(hx - 2.6, hy + 82);
  ctx.closePath(); ctx.fill();
  // hinges on the left edge
  for (const hyy of [h * 0.16, h * 0.84]) {
    ctx.fillStyle = '#2c2822'; ctx.fillRect(0, hyy - 30, 58, 60);
    ctx.fillStyle = '#171410'; ctx.fillRect(0, hyy - 30, 12, 60);
    ctx.fillStyle = 'rgba(160,90,44,0.45)'; ctx.fillRect(8, hyy + 30, 34, 22);
  }
  // stencilled room number, half worn away
  paintedText(ctx, '3', w / 2, 118, 64, 'rgba(233,220,186,0.85)', rng, GREEN, { wear: 0.9 });
  streaks(ctx, w, rng, 18, 0, h * 0.15, h * 0.7, 'rgba(8,16,11,A)', 0.4, 7);
  dampBottom(ctx, w, h, rng, 0.16, 0.66);
  grain(ctx, w, h, rng, 5200, 0.15, true);
  vignette(ctx, w, h, 0.32);
}

// ---------- environment painters (v1.1: land around the station) ----------

// shared: mirror-smooth puddle blobs on colour + roughness canvases
function puddleBlobs(ctx, rctx, w, h, rng, n, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = rng() * h, r = rr(rng, rMin, rMax), rot = rng() * Math.PI;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(14,20,26,0.88)');
    g.addColorStop(0.8, 'rgba(18,25,31,0.62)');
    g.addColorStop(1, 'rgba(18,25,31,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * rr(rng, 0.45, 0.7), rot, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(176,196,210,0.20)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y - 2, r * 0.84, r * 0.46, rot, Math.PI * 1.05, Math.PI * 1.8); ctx.stroke();
    if (rctx) {
      const rg = rctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(6,6,6,0.97)');
      rg.addColorStop(0.85, 'rgba(16,16,16,0.85)');
      rg.addColorStop(1, 'rgba(16,16,16,0)');
      rctx.fillStyle = rg;
      rctx.beginPath(); rctx.ellipse(x, y, r, r * 0.55, rot, 0, Math.PI * 2); rctx.fill();
    }
  }
}

function paintWetEarth(ctx, w, h, rng, rctx) {
  ctx.fillStyle = '#2b2619'; ctx.fillRect(0, 0, w, h);
  if (rctx) { rctx.fillStyle = '#9a9a9a'; rctx.fillRect(0, 0, w, h); }
  blotches(ctx, w, h, rng, 52, ['rgba(24,20,12,A)', 'rgba(66,54,34,A)', 'rgba(40,48,28,A)', 'rgba(84,70,44,A)'], 36, 200, 0.5);
  // churned mud: darker, glossier smears with drag streaks
  blotches(ctx, w, h, rng, 26, ['rgba(16,13,8,A)', 'rgba(30,24,14,A)'], 30, 130, 0.55);
  if (rctx) blotches(rctx, w, h, rng, 26, ['rgba(52,52,52,A)', 'rgba(80,80,80,A)'], 30, 130, 0.6);
  for (let i = 0; i < 90; i++) { // boot / wheel drag marks in the mud
    const x = rng() * w, y = rng() * h, a = rng() * Math.PI;
    ctx.strokeStyle = `rgba(14,11,7,${rr(rng, 0.25, 0.55)})`;
    ctx.lineWidth = rr(rng, 2, 5); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * rr(rng, 24, 90), y + Math.sin(a) * rr(rng, 10, 40)); ctx.stroke();
  }
  // embedded stones + broken brick bits
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = pick(rng, ['rgba(120,114,100,0.7)', 'rgba(70,66,58,0.8)', 'rgba(122,66,44,0.65)', 'rgba(46,44,38,0.8)']);
    ctx.beginPath();
    ctx.ellipse(rng() * w, rng() * h, rr(rng, 1.6, 6), rr(rng, 1.2, 4), rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // sparse wet grass + leaf litter
  for (let i = 0; i < 700; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.strokeStyle = `rgba(${pick(rng, ['52,84,40', '38,66,34', '96,110,56'])},${rr(rng, 0.3, 0.75)})`;
    ctx.lineWidth = rr(rng, 1, 2.2);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rr(rng, -5, 5), y - rr(rng, 5, 12), x + rr(rng, -10, 10), y - rr(rng, 8, 20));
    ctx.stroke();
  }
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgba(${pick(rng, ['96,70,34', '74,54,26', '52,64,30'])},${rr(rng, 0.35, 0.8)})`;
    ctx.beginPath();
    ctx.ellipse(rng() * w, rng() * h, rr(rng, 2.4, 6), rr(rng, 1.4, 3.4), rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  puddleBlobs(ctx, rctx, w, h, rng, 6, 40, 110);
  grain(ctx, w, h, rng, 5200, 0.16, true);
  if (rctx) grain(rctx, w, h, rng, 2400, 0.2, true);
}

function paintGrassGround(ctx, w, h, rng, rctx) {
  ctx.fillStyle = '#1d2a17'; ctx.fillRect(0, 0, w, h);
  if (rctx) { rctx.fillStyle = '#c2c2c2'; rctx.fillRect(0, 0, w, h); }
  blotches(ctx, w, h, rng, 48, ['rgba(16,26,12,A)', 'rgba(44,66,30,A)', 'rgba(58,72,34,A)', 'rgba(30,40,20,A)'], 40, 210, 0.55);
  // mud worn through the grass (paths, drip lines) — glossier than grass
  blotches(ctx, w, h, rng, 20, ['rgba(38,30,18,A)', 'rgba(24,19,11,A)'], 26, 120, 0.6);
  if (rctx) blotches(rctx, w, h, rng, 20, ['rgba(70,70,70,A)'], 26, 120, 0.65);
  // thousands of blade strokes, wet dark at base, pale tips catching light
  for (let i = 0; i < 5200; i++) {
    const x = rng() * w, y = rng() * h, len = rr(rng, 7, 22), lean = rr(rng, -8, 8);
    ctx.strokeStyle = `rgba(${pick(rng, ['34,58,28', '46,76,36', '62,92,44', '84,106,52', '26,44,24'])},${rr(rng, 0.4, 0.9)})`;
    ctx.lineWidth = rr(rng, 1, 2.4); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.4, y - len * 0.6, x + lean, y - len);
    ctx.stroke();
  }
  // clover / weed rosettes + dry straw flecks
  for (let i = 0; i < 160; i++) {
    const x = rng() * w, y = rng() * h;
    for (let j = 0; j < 5; j++) {
      ctx.fillStyle = `rgba(66,98,48,${rr(rng, 0.4, 0.8)})`;
      ctx.beginPath();
      ctx.ellipse(x + rr(rng, -7, 7), y + rr(rng, -5, 5), rr(rng, 2.4, 5), rr(rng, 1.6, 3.2), rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 240; i++) {
    ctx.strokeStyle = `rgba(150,132,80,${rr(rng, 0.2, 0.5)})`;
    ctx.lineWidth = 1.2;
    const x = rng() * w, y = rng() * h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rr(rng, -14, 14), y + rr(rng, -4, 4)); ctx.stroke();
  }
  puddleBlobs(ctx, rctx, w, h, rng, 4, 34, 90);
  grain(ctx, w, h, rng, 4200, 0.14, true);
  if (rctx) grain(rctx, w, h, rng, 2000, 0.18, true);
}

function paintBark(ctx, w, h, rng) {
  ctx.fillStyle = '#33291d'; ctx.fillRect(0, 0, w, h);
  // long vertical fissures: dark cracks with lit ridges beside them
  for (let i = 0; i < 130; i++) {
    let x = rng() * w;
    const wd = rr(rng, 2, 7);
    ctx.strokeStyle = `rgba(12,9,6,${rr(rng, 0.55, 0.95)})`;
    ctx.lineWidth = wd; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, -10);
    for (let y = 0; y <= h + 10; y += 42) { x += rr(rng, -7, 7); ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = `rgba(150,128,96,${rr(rng, 0.14, 0.34)})`;
    ctx.lineWidth = wd * 0.5;
    ctx.beginPath(); ctx.moveTo(x + wd, -10);
    for (let y = 0; y <= h + 10; y += 42) ctx.lineTo(x + wd + rr(rng, -6, 6), y);
    ctx.stroke();
  }
  blotches(ctx, w, h, rng, 30, ['rgba(20,16,10,A)', 'rgba(88,72,50,A)', 'rgba(52,44,32,A)'], 30, 150, 0.45);
  // monsoon moss + algae, heavier low on the trunk
  for (let i = 0; i < 420; i++) {
    const y = h - Math.pow(rng(), 1.6) * h;
    ctx.fillStyle = `rgba(${pick(rng, ['44,72,36', '58,88,44', '30,54,30'])},${rr(rng, 0.2, 0.65)})`;
    ctx.beginPath(); ctx.arc(rng() * w, y, rr(rng, 1.6, 6), 0, Math.PI * 2); ctx.fill();
  }
  // rain-dark wet streaks
  streaks(ctx, w, rng, 30, 0, h * 0.3, h, 'rgba(10,10,8,A)', 0.42, 8);
  grain(ctx, w, h, rng, 4400, 0.16, true);
}

// alpha-cutout grass tuft: blades fanning from a base point (crossed planes)
function paintGrassTuft(ctx, w, h, rng) {
  ctx.clearRect(0, 0, w, h);
  const bx = w / 2, by = h + 6;
  for (let i = 0; i < 130; i++) {
    const spread = (rng() - 0.5) * w * 0.92;
    const len = h * rr(rng, 0.42, 0.98) * (1 - Math.abs(spread) / w * 0.55);
    const tipX = bx + spread, tipY = by - len;
    const grad = ctx.createLinearGradient(bx, by, tipX, tipY);
    grad.addColorStop(0, pick(rng, ['#16240f', '#1c2f14', '#14200e']));
    grad.addColorStop(0.7, pick(rng, ['#2c4c22', '#35592a', '#27431f']));
    grad.addColorStop(1, pick(rng, ['#5d7f3e', '#6d8c46', '#4c6c34']));
    ctx.strokeStyle = grad;
    ctx.lineWidth = rr(rng, 2.4, 5.2); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx + rr(rng, -14, 14), by);
    ctx.quadraticCurveTo(bx + spread * 0.35, by - len * 0.62, tipX, tipY);
    ctx.stroke();
  }
  // seed heads on a few tall stems
  for (let i = 0; i < 14; i++) {
    const x = bx + (rng() - 0.5) * w * 0.6, y = h * rr(rng, 0.06, 0.3);
    ctx.strokeStyle = 'rgba(120,116,72,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(x, (by + y) / 2, x, y + 16); ctx.stroke();
    ctx.fillStyle = 'rgba(150,140,88,0.9)';
    ctx.beginPath(); ctx.ellipse(x, y, 4.5, 13, rr(rng, -0.3, 0.3), 0, Math.PI * 2); ctx.fill();
  }
}

// alpha-cutout leaf cluster for creepers / vines / bush dressing
function paintLeafCluster(ctx, w, h, rng) {
  ctx.clearRect(0, 0, w, h);
  // wandering vine stems first, leaves over them
  for (let i = 0; i < 9; i++) {
    let x = rng() * w, y = -8;
    ctx.strokeStyle = `rgba(34,42,24,${rr(rng, 0.6, 0.95)})`;
    ctx.lineWidth = rr(rng, 2.4, 4.6); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    while (y < h + 8) { y += rr(rng, 26, 60); x += rr(rng, -42, 42); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  for (let i = 0; i < 340; i++) {
    // denser toward the top, thinning to tendrils at the bottom
    const x = rng() * w, y = Math.pow(rng(), 1.35) * h;
    const s = rr(rng, 9, 26) * (1 - y / h * 0.35);
    const a = rng() * Math.PI * 2;
    const tone = pick(rng, ['#1e3a1c', '#274a22', '#2f5528', '#1a3018', '#3a6230', '#24401f']);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.72, -s * 0.3, 0, s);
    ctx.quadraticCurveTo(-s * 0.72, -s * 0.3, 0, -s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,170,110,0.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -s * 0.9); ctx.lineTo(0, s * 0.9); ctx.stroke();
    // wet sheen dot
    ctx.fillStyle = 'rgba(200,220,225,0.28)';
    ctx.beginPath(); ctx.arc(-s * 0.22, -s * 0.34, s * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function paintSackcloth(ctx, w, h, rng) {
  ctx.fillStyle = '#8a764f'; ctx.fillRect(0, 0, w, h);
  // woven jute: crosshatch threads with per-thread tone jitter
  for (let y = 0; y < h; y += 5) {
    ctx.fillStyle = `rgba(${rng() < 0.5 ? '60,48,28' : '196,172,124'},${rr(rng, 0.14, 0.34)})`;
    ctx.fillRect(0, y, w, 2.4);
  }
  for (let x = 0; x < w; x += 5) {
    ctx.fillStyle = `rgba(${rng() < 0.5 ? '60,48,28' : '196,172,124'},${rr(rng, 0.1, 0.28)})`;
    ctx.fillRect(x, 0, 2.4, h);
  }
  blotches(ctx, w, h, rng, 26, ['rgba(70,56,32,A)', 'rgba(40,34,20,A)', 'rgba(170,148,104,A)'], 36, 170, 0.42);
  // stencilled goods marking, half worn away
  ctx.fillStyle = 'rgba(122,46,29,0.75)'; ctx.fillRect(0, h * 0.3, w, 10);
  ctx.fillStyle = 'rgba(29,59,42,0.7)'; ctx.fillRect(0, h * 0.3 + 16, w, 6);
  paintedText(ctx, 'BHAIRAVPUR', w / 2, h * 0.48, 54, 'rgba(52,40,24,0.85)', rng, '#8a764f', { spacing: 6, wear: 0.9 });
  paintedText(ctx, '50 KG', w / 2, h * 0.62, 44, 'rgba(52,40,24,0.8)', rng, '#8a764f', { spacing: 4, wear: 0.9 });
  // stitched seam + damp foot
  ctx.strokeStyle = 'rgba(52,40,24,0.7)'; ctx.lineWidth = 3; ctx.setLineDash([12, 9]);
  ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(w, 26); ctx.stroke();
  ctx.setLineDash([]);
  dampBottom(ctx, w, h, rng, 0.24, 0.5);
  grain(ctx, w, h, rng, 4600, 0.15, true);
}

function paintSky(ctx, w, h, rng) {
  // monsoon night on a dome: canvas middle = horizon, top = zenith
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#03060b');
  g.addColorStop(0.28, '#081118');
  g.addColorStop(0.44, '#13211f');
  g.addColorStop(0.5, '#2b3b30');
  g.addColorStop(0.55, '#16211a');
  g.addColorStop(1, '#0a100c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // distant town / yard glow smudge at the horizon on one side
  const glow = ctx.createRadialGradient(w * 0.72, h * 0.5, 10, w * 0.72, h * 0.5, w * 0.42);
  glow.addColorStop(0, 'rgba(214,164,92,0.20)');
  glow.addColorStop(1, 'rgba(214,164,92,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  // ragged cloud bands: darker bellies, faintly lit tops
  for (let i = 0; i < 90; i++) {
    const y = Math.pow(rng(), 1.25) * h * 0.52, cw = rr(rng, 120, 460), ch = rr(rng, 12, 44);
    const x = rng() * w;
    const cg = ctx.createRadialGradient(x, y, 0, x, y, cw / 2);
    const dark = rng() < 0.62;
    cg.addColorStop(0, dark ? `rgba(4,8,10,${rr(rng, 0.25, 0.55)})` : `rgba(96,116,120,${rr(rng, 0.08, 0.2)})`);
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(x, y, cw / 2, ch, 0, 0, Math.PI * 2); ctx.fill();
    // wrap horizontally so the dome seam is invisible
    ctx.beginPath(); ctx.ellipse(x - w, y, cw / 2, ch, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w, y, cw / 2, ch, 0, 0, Math.PI * 2); ctx.fill();
  }
  // a few stars drowned in murk, only high up
  for (let i = 0; i < 55; i++) {
    const y = Math.pow(rng(), 2) * h * 0.4;
    ctx.fillStyle = `rgba(220,232,240,${rr(rng, 0.05, 0.28) * (1 - y / (h * 0.45))})`;
    ctx.fillRect(rng() * w, y, rr(rng, 1, 2.2), rr(rng, 1, 2.2));
  }
  grain(ctx, w, h, rng, 9000, 0.05, true);
}

function paintFogPuff(ctx, w, h, rng) {
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const x = w / 2 + (rng() - 0.5) * w * 0.55;
    const y = h / 2 + (rng() - 0.5) * h * 0.4;
    const r = rr(rng, w * 0.14, w * 0.34);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${rr(rng, 0.05, 0.13)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- signboard maker ----------
function makeSignTexture(THREE, text, sub, opts, seed) {
  const o = opts || {};
  const isPlate = !sub && String(text).length <= 2;
  const w = o.width || (isPlate ? 512 : 1024);
  const h = o.height || (isPlate ? 512 : 328);
  const bg = o.bg || GREEN, fg = o.fg || CREAM_LIGHT;
  const rng = makeRng(seed);
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  // tonal variation + brush bands so flat colours still read as painted board
  blotches(ctx, w, h, rng, 22, ['rgba(0,0,0,A)', 'rgba(255,246,220,A)'], 40, 200, 0.16);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(${rng() < 0.5 ? '255,246,220' : '0,0,0'},${rr(rng, 0.02, 0.07)})`;
    ctx.fillRect(0, rng() * h, w, rr(rng, 3, 14));
  }
  // double painted border
  ctx.strokeStyle = fg; ctx.globalAlpha = 0.92; ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.globalAlpha = 0.5; ctx.lineWidth = 2.2;
  ctx.strokeRect(28, 28, w - 56, h - 56);
  ctx.globalAlpha = 1;
  const hasSub = !!(sub && String(sub).length);
  const mainPx = fitPx(ctx, String(text), hasSub ? h * 0.42 : h * 0.52, w - 130, 700, 0.05);
  paintedText(ctx, String(text), w / 2, hasSub ? h * 0.38 : h * 0.5, mainPx, fg, rng, bg,
    { spacing: mainPx * 0.05, wear: 0.55 });
  if (hasSub) {
    const subPx = fitPx(ctx, String(sub), h * 0.24, w - 170, 700, 0.08);
    paintedText(ctx, String(sub), w / 2, h * 0.74, subPx, fg, rng, bg,
      { spacing: subPx * 0.08, wear: 0.55 });
  }
  // wear: peeling flecks, streaks, scratches, rust bolts, damp foot
  for (let i = 0; i < 9; i++) {
    peelPatch(ctx, rng() * w, rng() * h, rr(rng, 7, 26), rng,
      pick(rng, ['#8d8271', '#6e3a1e', '#c9b98f']), 'rgba(10,10,8,0.55)');
  }
  streaks(ctx, w, rng, 20, 0, h * 0.25, h, 'rgba(8,10,8,A)', 0.36, 7);
  scratches(ctx, w, h, rng, 14, 'rgba(233,220,186,A)', 0.3);
  bolts(ctx, w, h, rng, 42, 7.5);
  dampBottom(ctx, w, h, rng, 0.18, 0.4);
  grain(ctx, w, h, rng, 5200, 0.13, true);
  vignette(ctx, w, h, 0.3);
  return finishTexture(THREE, canvas);
}

function finishTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// roughness / data maps: linear, no sRGB decode
function finishDataTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------- public API ----------
export async function makeTextures(THREE) {
  let seed = 3171911;
  const build = (w, h, painter) => {
    const [canvas, ctx] = makeCanvas(w, h);
    painter(ctx, w, h, makeRng(seed += 7919));
    return finishTexture(THREE, canvas);
  };
  // colour + matching roughness map painted in one pass (wet ground sheen)
  const buildPair = (w, h, painter) => {
    const [canvas, ctx] = makeCanvas(w, h);
    const [rcanvas, rctx] = makeCanvas(w, h);
    painter(ctx, w, h, makeRng(seed += 7919), rctx);
    return [finishTexture(THREE, canvas), finishDataTexture(THREE, rcanvas)];
  };
  const [platformStone, platformStoneRough] = buildPair(512, 512, paintPlatformStone);
  const [ballast, ballastRough] = buildPair(512, 512, paintBallast);
  const [wetEarth, wetEarthRough] = buildPair(512, 512, paintWetEarth);
  const [grassGround, grassGroundRough] = buildPair(512, 512, paintGrassGround);

  const textures = {
    concrete: build(512, 512, paintConcrete),
    platformStone, platformStoneRough,
    wetEarth, wetEarthRough,
    grassGround, grassGroundRough,
    bark: build(256, 512, paintBark),
    grassTuft: build(256, 256, paintGrassTuft),
    leafCluster: build(384, 384, paintLeafCluster),
    sackcloth: build(512, 512, paintSackcloth),
    sky: build(1024, 512, paintSky),
    fogPuff: build(256, 128, paintFogPuff),
    wallPlaster: build(512, 512, paintWallPlaster),
    wallGreen: build(512, 512, paintWallGreen),
    brick: build(512, 512, paintBrick),
    rustMetal: build(512, 512, paintRustMetal),
    corrugated: build(512, 512, paintCorrugated),
    wood: build(512, 512, paintWood),
    woodDark: build(512, 512, paintWoodDark),
    paper: build(512, 704, paintPaper),
    marbleFloor: build(512, 512, paintMarbleFloor),
    tiles: build(512, 512, paintTiles),
    ballast, ballastRough,
    roofTiles: build(512, 512, paintRoofTiles),
    posterA: build(512, 768, paintPosterA),
    posterB: build(512, 768, paintPosterB),
    posterC: build(512, 768, paintPosterC),
    departureBoard: build(1024, 640, paintDepartureBoard),
    stationSign: build(1024, 128, paintStationSign),
    clockFace: build(512, 512, paintClockFace),
    trainSide: build(1024, 512, paintTrainSide),
    windowGlow: build(512, 768, paintWindowGlow),
    doorWood: build(512, 1024, paintDoorWood),
    signTexture(text, sub = '', opts = {}) {
      return makeSignTexture(THREE, text, sub, opts, seed += 104729);
    },
  };
  await overlayPhotoTextures(THREE, textures);
  return textures;
}

// ---------- v2.0 photo PBR overlay ----------
// key in `textures` -> [diff, rough, normal] files under assets/textures/.
// rough/normal land in textures.roughs[key] / textures.normals[key] for
// main.js pbrMat(); diff replaces the procedural map in place.
const PHOTO_SETS = {
  platformStone: ['platform-diff.jpg', 'platform-rough.jpg', 'platform-normal.jpg'],
  wallPlaster: ['plaster-cream-diff.jpg', 'painted-rough.jpg', 'painted-normal.jpg'],
  plasterDamaged: ['plaster-diff.jpg', 'plaster-rough.jpg', 'plaster-normal.jpg'],
  wallGreen: ['painted-green-diff.jpg', 'painted-rough.jpg', 'painted-normal.jpg'],
  brick: ['brick-diff.jpg', 'brick-rough.jpg', 'brick-normal.jpg'],
  ballast: ['ballast-diff.jpg', 'ballast-rough.jpg', 'ballast-normal.jpg'],
  rustMetal: ['rust-diff.jpg', 'rust-rough.jpg', 'rust-normal.jpg'],
  corrugated: ['corrugated-diff.jpg', 'corrugated-rough.jpg', 'corrugated-normal.jpg'],
  wood: ['wood-diff.jpg', 'wood-rough.jpg', 'wood-normal.jpg'],
  woodDark: ['wood-dark-diff.jpg', 'wood-rough.jpg', 'wood-normal.jpg'],
  doorWood: ['door-diff.jpg', 'wood-rough.jpg', 'wood-normal.jpg'],
  marbleFloor: ['terrazzo-diff.jpg', 'terrazzo-rough.jpg', 'terrazzo-normal.jpg'],
  tiles: ['tiles-diff.jpg', 'tiles-rough.jpg', 'tiles-normal.jpg'],
  wetEarth: ['dirt-diff.jpg', 'dirt-rough.jpg', 'dirt-normal.jpg'],
  grassGround: ['grass-diff.jpg', 'grass-rough.jpg', null],
  roofTiles: ['rooftiles-diff.jpg', 'rooftiles-rough.jpg', 'rooftiles-normal.jpg'],
  bark: ['bark-diff.jpg', 'bark-rough.jpg', 'bark-normal.jpg'],
  concrete: ['concrete-diff.jpg', 'concrete-rough.jpg', 'concrete-normal.jpg'],
};
// real Indian railway station photographs, hung as framed prints in-world
const PHOTO_PRINTS = {
  howrah: 'photo-howrah.jpg',
  darjeeling: 'photo-darjeeling.jpg',
  hyderabad: 'photo-hyderabad.jpg',
  bandra: 'photo-bandra.jpg',
};
const PHOTO_BASE = 'assets/textures/';

function loadPhotoImage(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // procedural fallback stays
    img.src = PHOTO_BASE + file;
  });
}

async function overlayPhotoTextures(THREE, textures) {
  textures.plasterDamaged = textures.wallPlaster; // fallback until photo lands
  textures.roughs = {};
  textures.normals = {};
  textures.photos = {};
  textures.photoLoaded = [];
  textures._swapListeners = [];
  // Pre-create every photo texture NOW, seeded with the procedural canvas
  // (or a neutral data canvas). Materials clone these during buildWorld;
  // clones share the texture Source, so swapping .image in place when the
  // photo arrives updates the whole scene live — boot never waits on disk,
  // and a failed load simply leaves the procedural texture in place.
  const neutral = (rgb) => {
    const [c, ctx] = makeCanvas(4, 4);
    ctx.fillStyle = rgb; ctx.fillRect(0, 0, 4, 4);
    return c;
  };
  const seed = (image, srgb) => {
    const tex = new THREE.Texture(image);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (srgb && THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  const swapIn = (target, file, key) => loadPhotoImage(file).then((img) => {
    if (!img) return;
    target.image = img;
    target.needsUpdate = true;
    if (key) textures.photoLoaded.push(key);
    for (const fn of textures._swapListeners) fn(target);
  });
  const jobs = [];
  for (const [key, [diff, rough, normal]] of Object.entries(PHOTO_SETS)) {
    textures[key] = seed(textures[key].image, true);
    jobs.push(swapIn(textures[key], diff, key));
    if (rough) { textures.roughs[key] = seed(neutral('#b4b4b4'), false); jobs.push(swapIn(textures.roughs[key], rough)); }
    if (normal) { textures.normals[key] = seed(neutral('#8080ff'), false); jobs.push(swapIn(textures.normals[key], normal)); }
  }
  for (const [key, file] of Object.entries(PHOTO_PRINTS)) {
    textures.photos[key] = seed(textures.paper.image, true); // blank print until photo lands
    jobs.push(swapIn(textures.photos[key], file));
  }
  // brief grace period so first frames are usually photographic already;
  // anything slower still swaps in live via the listeners above.
  await Promise.race([
    Promise.all(jobs),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}
