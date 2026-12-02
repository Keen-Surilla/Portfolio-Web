import { HEROES } from './heroes';
import { drawBossArena } from './bossArt';

const OUT = '#170f22';
const WOOD = { light: '#a56a3b', mid: '#7b4a28', dark: '#4f2f1b' };
const BOOKS = ['#8c2f39', '#2f5d8c', '#3f7d4a', '#b8862b', '#6a3d8a', '#d8d0c0', '#9a4f1f'];
const SKIN = '#e8b890';
const TORCH_X = [3, 9, 15, 21, 27, 33]; // torches on the back wall (tiles)
const BANNER_X = [6, 12, 24, 30];
const GATE = { x: 16.8, w: 2.4 }; // the arched door in the back wall

// How tall each kind of furniture looks above its footprint (in tiles), and where it glows.
const LOOKS = {
  shelf: { rise: 0.7, lights: [] },
  weapons: { rise: 0.55, lights: [] },
  barrel: { rise: 0.45, lights: [] },
  barrels: { rise: 0.5, lights: [] },
  crate: { rise: 0.3, lights: [] },
  table: {
    rise: 0.5,
    lights: [
      { fx: 0.2, fy: 0.2, r: 2.4, c: '255,170,70' },
      { fx: 0.8, fy: 0.2, r: 2.4, c: '255,170,70' },
    ],
  },
  bench: { rise: 0.35, lights: [] },
  altar: { rise: 0.6, lights: [{ fx: 0.5, fy: 0.18, r: 2.8, c: '150,110,255' }] },
  chests: { rise: 0.45, lights: [{ fx: 0.5, fy: 0.5, r: 2.4, c: '255,205,90' }] },
};

const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const hash2 = (a, b) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return Math.abs(h ^ (h >>> 16));
};
const mk = (w, h, dpr) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  return [c, g];
};
const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
};
const outline = (g, w = 2) => {
  g.lineWidth = w;
  g.strokeStyle = OUT;
  g.stroke();
};

// ---------------------------------------------------------------- floor
const floorTile = (T, dpr, seed) => {
  const [c, g] = mk(T, T, dpr);
  const r = rng(seed * 977 + 13);
  const tones = [
    '#4b4066',
    '#473c61',
    '#4f446b',
    '#42385c',
    '#4a3f62',
    '#453b5f',
    '#4d4267',
    '#443a5d',
  ];
  g.fillStyle = tones[seed % tones.length];
  g.fillRect(0, 0, T, T);
  for (let i = 0; i < 10; i += 1) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    const s = T * (0.15 + r() * 0.3);
    g.fillRect(r() * T, r() * T, s, s * (0.5 + r() * 0.6));
  }
  const px = Math.max(1, Math.round(T / 20));
  for (let i = 0; i < 16; i += 1) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.20)';
    g.fillRect(Math.floor((r() * T) / px) * px, Math.floor((r() * T) / px) * px, px, px);
  }
  g.fillStyle = 'rgba(20,12,34,0.55)';
  const seam = Math.round(T * (0.35 + r() * 0.3));
  if (seed % 3 === 0) g.fillRect(seam, 0, 1, T / 2);
  if (seed % 3 === 1) g.fillRect(0, seam, T / 2, 1);
  if (seed % 5 === 0) {
    // a crack
    g.strokeStyle = 'rgba(15,8,26,0.7)';
    g.lineWidth = 1;
    g.beginPath();
    let x = T * (0.2 + r() * 0.5);
    let y = T * 0.15;
    g.moveTo(x, y);
    for (let i = 0; i < 4; i += 1) {
      x += (r() - 0.5) * T * 0.25;
      y += T * 0.18;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  if (seed % 7 === 0) {
    // moss in a corner
    g.fillStyle = 'rgba(80,140,92,0.35)';
    g.beginPath();
    g.ellipse(T * 0.15, T * 0.85, T * 0.28, T * 0.16, 0.4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.fillRect(0, 0, T, 2);
  g.fillRect(0, 0, 2, T);
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(0, T - 2, T, 2);
  g.fillRect(T - 2, 0, 2, T);
  g.strokeStyle = '#211830';
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, T - 1, T - 1);
  return c;
};

// ---------------------------------------------------------------- back wall (bricks, banners, torch brackets, gate)
const wallStrip = (T, dpr, cols, wallTop) => {
  const W = cols * T;
  const H = Math.ceil(wallTop * T);
  const k = T / 40;
  const [c, g] = mk(W, H, dpr);
  g.fillStyle = '#2d2340';
  g.fillRect(0, 0, W, H);
  const bh = Math.max(8, Math.round(T * 0.3));
  const bw = Math.round(T * 0.62);
  const r = rng(99);
  for (let row = 0; row * bh < H; row += 1) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -off; x < W; x += bw) {
      const s = r();
      g.fillStyle = s < 0.33 ? '#352a4a' : s < 0.66 ? '#30263f' : '#3a2f52';
      g.fillRect(x + 1, row * bh + 1, bw - 2, bh - 2);
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(x + 1, row * bh + 1, bw - 2, 1);
    }
  }
  const top = g.createLinearGradient(0, 0, 0, H);
  top.addColorStop(0, 'rgba(0,0,0,0.55)');
  top.addColorStop(0.6, 'rgba(0,0,0,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, W, H);
  // banners
  BANNER_X.forEach((bx, i) => {
    const x = bx * T - 9 * k;
    g.fillStyle = i % 2 ? '#4a2a6b' : '#7b1e2a';
    g.beginPath();
    g.moveTo(x, 3 * k);
    g.lineTo(x + 18 * k, 3 * k);
    g.lineTo(x + 18 * k, H - 9 * k);
    g.lineTo(x + 9 * k, H - 5 * k);
    g.lineTo(x, H - 9 * k);
    g.closePath();
    g.fill();
    outline(g, 1.5);
    g.fillStyle = '#d4a73a';
    g.fillRect(x, 3 * k, 18 * k, 2 * k);
    g.beginPath();
    g.arc(x + 9 * k, H * 0.42, 3 * k, 0, Math.PI * 2);
    g.fill();
  });
  // torch brackets
  TORCH_X.forEach((tx) => {
    const x = tx * T;
    g.fillStyle = '#5a3a22';
    g.fillRect(x - 1.5 * k, H * 0.58, 3 * k, H * 0.34);
    g.fillStyle = '#2a2030';
    rr(g, x - 4 * k, H * 0.52, 8 * k, 6 * k, 1.5 * k);
    g.fill();
    outline(g, 1);
  });
  // the gate
  const gx = GATE.x * T;
  const gw = GATE.w * T;
  g.fillStyle = '#4a3e60';
  g.fillRect(gx - 3 * k, 1, gw + 6 * k, H - 1);
  g.fillStyle = '#4a2c18';
  rr(g, gx + 3 * k, 3 * k, gw - 6 * k, H - 3 * k, [gw / 3, gw / 3, 0, 0]);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1;
  for (let i = 1; i < 6; i += 1) {
    g.beginPath();
    g.moveTo(gx + (gw * i) / 6, 5 * k);
    g.lineTo(gx + (gw * i) / 6, H);
    g.stroke();
  }
  g.fillStyle = '#2a2030';
  g.fillRect(gx + 3 * k, H * 0.55, gw - 6 * k, 2.5 * k);
  g.fillStyle = '#d4a73a';
  for (let i = 0; i < 5; i += 1)
    g.fillRect(gx + gw * (0.18 + i * 0.16), H * 0.55 + 0.5 * k, 2 * k, 1.5 * k);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, H - 3, W, 3);
  return c;
};

// ---------------------------------------------------------------- red carpet from the gate to the big table
const rugCanvas = (rug, T, dpr) => {
  const w = rug.w * T;
  const h = rug.h * T;
  const k = T / 40;
  const [c, g] = mk(w, h, dpr);
  g.fillStyle = '#7b1f2e';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d4a73a';
  g.lineWidth = 2 * k;
  g.strokeRect(4 * k, 0, w - 8 * k, h - 2 * k);
  g.strokeStyle = '#4d1019';
  g.lineWidth = 1.5 * k;
  g.strokeRect(9 * k, 0, w - 18 * k, h - 6 * k);
  g.fillStyle = '#d4a73a';
  for (let y = 0.9 * T; y < h - T * 0.6; y += 1.5 * T) {
    g.beginPath();
    g.moveTo(w / 2, y - 6 * k);
    g.lineTo(w / 2 + 6 * k, y);
    g.lineTo(w / 2, y + 6 * k);
    g.lineTo(w / 2 - 6 * k, y);
    g.closePath();
    g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, w, 3);
  return c;
};

// ---------------------------------------------------------------- loose things lying on the floor
const makeDecals = (furniture, cols, rows, wallTop, rug) => {
  const r = rng(2024);
  const types = ['bones', 'rubble', 'moss', 'coins', 'puddle'];
  const out = [];
  for (let i = 0; out.length < 34 && i < 500; i += 1) {
    const x = 1 + r() * (cols - 2);
    const y = wallTop + 0.6 + r() * (rows - wallTop - 1.4);
    const type = types[Math.floor(r() * types.length)];
    const s = 0.7 + r() * 0.6;
    const a = r() * Math.PI * 2;
    const nearFurniture = furniture.some(
      (f) => x > f.x - 0.8 && x < f.x + f.w + 0.8 && y > f.y - 1.2 && y < f.y + f.h + 0.8
    );
    const onRug = x > rug.x - 0.5 && x < rug.x + rug.w + 0.5 && y < rug.y + rug.h;
    if (!nearFurniture && !onRug) out.push({ x, y, type, s, a });
  }
  return out;
};

const drawDecal = (g, d, x, y, T) => {
  const k = (T / 40) * d.s;
  g.save();
  g.translate(x, y);
  g.rotate(d.a * 0.3);
  if (d.type === 'bones') {
    g.strokeStyle = OUT;
    g.lineWidth = 4 * k;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-9 * k, 5 * k);
    g.lineTo(8 * k, 7 * k);
    g.stroke();
    g.strokeStyle = '#d9d2bf';
    g.lineWidth = 2.4 * k;
    g.stroke();
    g.fillStyle = '#d9d2bf';
    g.beginPath();
    g.ellipse(-3 * k, -2 * k, 6.5 * k, 5.5 * k, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.2);
    g.fillStyle = OUT;
    g.beginPath();
    g.arc(-5.5 * k, -2.5 * k, 1.5 * k, 0, Math.PI * 2);
    g.arc(-0.5 * k, -2.5 * k, 1.5 * k, 0, Math.PI * 2);
    g.fill();
  } else if (d.type === 'rubble') {
    [
      [-6, 2, 5],
      [1, 4, 4],
      [5, -1, 3.2],
      [-1, -3, 3],
    ].forEach(([dx, dy, s]) => {
      g.fillStyle = '#5a4f73';
      g.fillRect(dx * k, dy * k, s * 1.6 * k, s * k);
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fillRect(dx * k, dy * k, s * 1.6 * k, 1);
    });
  } else if (d.type === 'moss') {
    g.fillStyle = 'rgba(80,140,92,0.5)';
    g.beginPath();
    g.ellipse(0, 0, 13 * k, 7 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(120,190,120,0.35)';
    g.beginPath();
    g.ellipse(-3 * k, -1 * k, 6 * k, 3 * k, 0, 0, Math.PI * 2);
    g.fill();
  } else if (d.type === 'coins') {
    [
      [-4, 0],
      [3, 2],
      [0, -3],
    ].forEach(([dx, dy]) => {
      g.fillStyle = '#d4a73a';
      g.beginPath();
      g.arc(dx * k, dy * k, 3 * k, 0, Math.PI * 2);
      g.fill();
      outline(g, 1);
      g.fillStyle = '#fff1a8';
      g.fillRect((dx - 1.2) * k, (dy - 1.5) * k, 1.5 * k, 1.5 * k);
    });
  } else {
    g.fillStyle = 'rgba(30,40,90,0.55)';
    g.beginPath();
    g.ellipse(0, 0, 12 * k, 6 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(160,190,255,0.35)';
    g.lineWidth = 1;
    g.stroke();
  }
  g.restore();
};

// ---------------------------------------------------------------- furniture painters
const grain = (g, x, y, w, h, seed, n) => {
  const r = rng(seed);
  g.strokeStyle = 'rgba(0,0,0,0.16)';
  g.lineWidth = 1;
  for (let i = 0; i < n; i += 1) {
    const yy = y + r() * h;
    g.beginPath();
    g.moveTo(x + r() * w * 0.2, yy);
    g.lineTo(x + w * (0.5 + r() * 0.5), yy);
    g.stroke();
  }
};

const barrel = (g, cx, by, rad) => {
  const h = rad * 2.1;
  const y0 = by - h;
  const body = g.createLinearGradient(cx - rad, 0, cx + rad, 0);
  body.addColorStop(0, WOOD.dark);
  body.addColorStop(0.45, WOOD.light);
  body.addColorStop(1, WOOD.dark);
  rr(g, cx - rad, y0 + rad * 0.4, rad * 2, h - rad * 0.55, rad * 0.4);
  g.fillStyle = body;
  g.fill();
  outline(g, 2);
  g.fillStyle = '#3a2f45';
  g.fillRect(cx - rad, y0 + rad * 0.85, rad * 2, rad * 0.22);
  g.fillRect(cx - rad, by - rad * 0.75, rad * 2, rad * 0.22);
  g.fillStyle = '#8a5a32';
  g.beginPath();
  g.ellipse(cx, y0 + rad * 0.45, rad * 0.97, rad * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  outline(g, 2);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath();
  g.ellipse(cx, y0 + rad * 0.45, rad * 0.65, rad * 0.24, 0, 0, Math.PI * 2);
  g.fill();
};

const crate = (g, x, y, cw) => {
  const th = cw * 0.5;
  g.fillStyle = WOOD.light;
  g.fillRect(x, y, cw, th);
  outline(g, 2);
  g.fillStyle = WOOD.mid;
  g.fillRect(x, y + th, cw, cw - th);
  g.strokeStyle = OUT;
  g.lineWidth = 2;
  g.strokeRect(x, y + th, cw, cw - th);
  g.strokeStyle = WOOD.dark;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 3, y + th + 3);
  g.lineTo(x + cw - 3, y + cw - 3);
  g.moveTo(x + cw - 3, y + th + 3);
  g.lineTo(x + 3, y + cw - 3);
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x + cw * 0.33, y + 2);
  g.lineTo(x + cw * 0.33, y + th - 2);
  g.moveTo(x + cw * 0.66, y + 2);
  g.lineTo(x + cw * 0.66, y + th - 2);
  g.stroke();
};

const table = (g, w, h, T, feast) => {
  const ah = T * 0.4;
  const topH = h - ah - T * 0.1;
  [0.05, 0.95].forEach((fx) => {
    g.fillStyle = WOOD.mid;
    g.fillRect(w * fx - T * 0.09, h - ah, T * 0.18, ah + T * 0.1 - 2);
    g.strokeStyle = OUT;
    g.lineWidth = 1.5;
    g.strokeRect(w * fx - T * 0.09, h - ah, T * 0.18, ah + T * 0.1 - 2);
  });
  g.fillStyle = WOOD.dark;
  g.fillRect(2, h - ah - 2, w - 4, ah * 0.55);
  g.strokeStyle = OUT;
  g.lineWidth = 2;
  g.strokeRect(2, h - ah - 2, w - 4, ah * 0.55);
  rr(g, 0, h * 0.04, w, topH, 4);
  g.fillStyle = WOOD.light;
  g.fill();
  outline(g, 2);
  grain(g, 2, h * 0.04 + 2, w - 4, topH - 4, 31, Math.round(w / 12));
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(3, h * 0.04 + 2, w - 6, 2);
  if (!feast) return;
  const cy = h * 0.04 + topH / 2;
  g.fillStyle = '#7b1f2e';
  g.fillRect(w * 0.12, cy - topH * 0.2, w * 0.76, topH * 0.4);
  g.strokeStyle = '#d4a73a';
  g.lineWidth = 1.5;
  g.strokeRect(w * 0.12, cy - topH * 0.2, w * 0.76, topH * 0.4);
  [0.3, 0.5, 0.7].forEach((fx, i) => {
    g.fillStyle = '#d9d2bf';
    g.beginPath();
    g.ellipse(w * fx, cy + (i % 2 ? 4 : -2), T * 0.2, T * 0.1, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1);
    g.fillStyle = i === 1 ? '#c58f4f' : '#c0392b';
    g.beginPath();
    g.ellipse(w * fx, cy + (i % 2 ? 3 : -3), T * 0.1, T * 0.06, 0, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = '#c9a227';
  g.fillRect(w * 0.41, cy - 8, T * 0.1, T * 0.16);
  g.fillRect(w * 0.6, cy + 3, T * 0.1, T * 0.16);
  [0.2, 0.8].forEach((fx) => {
    // candles
    const cx = w * fx;
    const cyy = h * 0.04 + topH * 0.35;
    g.fillStyle = '#efe6c8';
    g.fillRect(cx - 2, cyy, 4, T * 0.22);
    outline(g, 1);
    g.fillStyle = '#ffb13b';
    g.beginPath();
    g.ellipse(cx, cyy - 3, 2.2, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.ellipse(cx, cyy - 2.5, 1, 2, 0, 0, Math.PI * 2);
    g.fill();
  });
};

const shelf = (g, w, h, T) => {
  const top = h * 0.1;
  const bodyH = h - top;
  rr(g, 0, top, w, bodyH, 3);
  g.fillStyle = WOOD.mid;
  g.fill();
  outline(g, 2);
  g.fillStyle = WOOD.dark;
  g.fillRect(2, top + 2, w - 4, T * 0.12);
  const rows = 3;
  const rh = (bodyH - T * 0.22) / rows;
  const r = rng(7);
  for (let i = 0; i < rows; i += 1) {
    const y0 = top + T * 0.18 + i * rh;
    g.fillStyle = '#2a1a22';
    g.fillRect(5, y0, w - 10, rh - 3);
    let x = 7;
    while (x < w - 14) {
      const bw = T * (0.1 + r() * 0.08);
      const bh = (rh - 6) * (0.65 + r() * 0.3);
      g.fillStyle = BOOKS[Math.floor(r() * BOOKS.length)];
      g.fillRect(x, y0 + rh - 3 - bh, bw, bh);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x, y0 + rh - 3 - bh, 1, bh);
      x += bw + 1;
      if (r() < 0.12) x += T * 0.25;
    }
    g.fillStyle = WOOD.light;
    g.fillRect(4, y0 + rh - 3, w - 8, 3);
  }
};

const weapons = (g, w, h, T) => {
  const top = h * 0.08;
  rr(g, 0, top, w, h - top, 3);
  g.fillStyle = '#3b2a3f';
  g.fill();
  outline(g, 2);
  g.fillStyle = WOOD.dark;
  g.fillRect(2, top + 2, w - 4, T * 0.14);
  const cy = top + (h - top) * 0.55;
  const cols = ['#8c2f39', '#2f5d8c', '#b8862b'];
  [0.2, 0.5, 0.8].forEach((fx, i) => {
    const cx = w * fx;
    const rad = T * 0.32;
    g.strokeStyle = '#cfd3dc';
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - rad * 1.3, cy - rad * 1.3);
    g.lineTo(cx + rad * 1.3, cy + rad * 1.3);
    g.stroke();
    g.fillStyle = cols[i];
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.fill();
    outline(g, 2);
    g.strokeStyle = '#cfc7b0';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, rad * 0.8, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#d4a73a';
    g.beginPath();
    g.arc(cx, cy, rad * 0.25, 0, Math.PI * 2);
    g.fill();
  });
  g.strokeStyle = '#8a8fa0';
  g.lineWidth = 2.5;
  [0.05, 0.95].forEach((fx) => {
    g.beginPath();
    g.moveTo(w * fx, top + 4);
    g.lineTo(w * fx, h - 4);
    g.stroke();
  });
};

const altar = (g, w, h, T) => {
  const frontH = T * 0.5;
  g.fillStyle = '#4a4262';
  g.fillRect(2, h - frontH, w - 4, frontH - 2);
  g.strokeStyle = OUT;
  g.lineWidth = 2;
  g.strokeRect(2, h - frontH, w - 4, frontH - 2);
  rr(g, 0, h * 0.12, w, h - frontH - h * 0.12 + 2, 4);
  g.fillStyle = '#6b6285';
  g.fill();
  outline(g, 2);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(3, h * 0.12 + 2, w - 6, 2);
  g.strokeStyle = '#b48cff';
  g.lineWidth = 1.5;
  for (let i = 0; i < 6; i += 1) {
    // glowing runes on the front
    const x = w * (0.12 + i * 0.15);
    g.beginPath();
    g.moveTo(x, h - frontH + 6);
    g.lineTo(x + 4, h - 8);
    g.lineTo(x + 8, h - frontH + 6);
    g.stroke();
  }
  const cx = w / 2;
  const cy = h * 0.3;
  g.fillStyle = '#9be7ff';
  g.beginPath();
  g.moveTo(cx, cy - T * 0.3);
  g.lineTo(cx + T * 0.16, cy);
  g.lineTo(cx, cy + T * 0.2);
  g.lineTo(cx - T * 0.16, cy);
  g.closePath();
  g.fill();
  outline(g, 1.5);
  g.fillStyle = '#ffffff';
  g.fillRect(cx - 1, cy - T * 0.18, 2, T * 0.14);
  [0.12, 0.88].forEach((fx) => {
    g.fillStyle = '#efe6c8';
    g.fillRect(w * fx - 2, h * 0.28, 4, T * 0.2);
    outline(g, 1);
    g.fillStyle = '#ffb13b';
    g.beginPath();
    g.ellipse(w * fx, h * 0.28 - 3, 2.2, 4, 0, 0, Math.PI * 2);
    g.fill();
  });
};

const chestBox = (g, x, y, cw, ch, open) => {
  g.fillStyle = WOOD.mid;
  g.fillRect(x, y + ch * 0.4, cw, ch * 0.6);
  g.strokeStyle = OUT;
  g.lineWidth = 2;
  g.strokeRect(x, y + ch * 0.4, cw, ch * 0.6);
  g.fillStyle = '#5a5568';
  g.fillRect(x + cw * 0.2, y + ch * 0.4, 3, ch * 0.6);
  g.fillRect(x + cw * 0.8 - 3, y + ch * 0.4, 3, ch * 0.6);
  g.fillStyle = '#d4a73a';
  g.fillRect(x + cw / 2 - 3, y + ch * 0.5, 6, 7);
  if (open) {
    g.fillStyle = '#d4a73a';
    g.beginPath();
    g.ellipse(x + cw / 2, y + ch * 0.4, cw * 0.46, ch * 0.2, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.5);
    g.fillStyle = '#fff1a8';
    g.fillRect(x + cw * 0.3, y + ch * 0.3, 3, 3);
    g.fillRect(x + cw * 0.6, y + ch * 0.36, 3, 3);
    g.fillStyle = WOOD.dark;
    g.fillRect(x + 2, y, cw - 4, ch * 0.22);
    g.strokeStyle = OUT;
    g.strokeRect(x + 2, y, cw - 4, ch * 0.22);
  } else {
    rr(g, x, y, cw, ch * 0.45, [cw * 0.3, cw * 0.3, 0, 0]);
    g.fillStyle = WOOD.light;
    g.fill();
    outline(g, 2);
    g.fillStyle = '#5a5568';
    g.fillRect(x + cw * 0.2, y + 1, 3, ch * 0.4);
    g.fillRect(x + cw * 0.8 - 3, y + 1, 3, ch * 0.4);
  }
};

const chests = (g, w, h, T) => {
  g.fillStyle = '#d4a73a';
  g.beginPath();
  g.ellipse(w * 0.5, h * 0.72, w * 0.22, h * 0.14, 0, 0, Math.PI * 2);
  g.fill();
  outline(g, 2);
  const r = rng(5);
  for (let i = 0; i < 12; i += 1) {
    g.fillStyle = r() < 0.4 ? '#fff1a8' : '#e8bf4a';
    g.beginPath();
    g.arc(w * (0.32 + r() * 0.36), h * (0.62 + r() * 0.15), 2.6, 0, Math.PI * 2);
    g.fill();
  }
  chestBox(g, w * 0.04, h * 0.3, T * 1.0, T * 0.9, false);
  chestBox(g, w * 0.66, h * 0.38, T * 1.0, T * 0.9, true);
};

const PAINT = {
  shelf: (g, w, h, T) => shelf(g, w, h, T),
  weapons: (g, w, h, T) => weapons(g, w, h, T),
  barrel: (g, w, h) => barrel(g, w / 2, h - 2, w * 0.42),
  barrels: (g, w, h, T) => {
    barrel(g, w * 0.28, h * 0.62, T * 0.5);
    barrel(g, w * 0.72, h * 0.62, T * 0.5);
    barrel(g, w * 0.5, h - 2, T * 0.56);
  },
  crate: (g, w, h) => {
    const cw = w * 0.95;
    crate(g, w * 0.025, h - cw * 1.85, cw);
    crate(g, w * 0.025, h - cw, cw);
  },
  table: (g, w, h, T) => table(g, w, h, T, true),
  bench: (g, w, h, T) => table(g, w, h, T, false),
  altar: (g, w, h, T) => altar(g, w, h, T),
  chests: (g, w, h, T) => chests(g, w, h, T),
};

const makeSprite = (f, T, dpr) => {
  const look = LOOKS[f.look] ? f.look : 'crate';
  const rise = LOOKS[look].rise;
  const w = f.w * T;
  const h = (f.h + rise) * T;
  const [c, g] = mk(w, h, dpr);
  PAINT[look](g, w, h, T);
  return { c, w, h, rise, lights: LOOKS[look].lights };
};

// ---------------------------------------------------------------- build everything once per tile size
export const makeArt = ({ tile, dpr, furniture, cols, rows, wallTop }) => {
  const rug = { x: 17.1, y: wallTop, w: 1.8, h: 10 - wallTop };
  const floor = [];
  for (let i = 0; i < 8; i += 1) floor.push(floorTile(tile, dpr, i));
  return {
    T: tile,
    dpr,
    cols,
    rows,
    wallTop,
    furniture,
    floor,
    sprites: furniture.map((f) => makeSprite(f, tile, dpr)),
    wall: wallStrip(tile, dpr, cols, wallTop),
    rug,
    rugC: rugCanvas(rug, tile, dpr),
    decals: makeDecals(furniture, cols, rows, wallTop, rug),
  };
};

// ---------------------------------------------------------------- live drawing
const flame = (g, x, y, k, t, i) => {
  const f = 1 + Math.sin(t * 0.017 + i * 2.1) * 0.12 + Math.sin(t * 0.041 + i) * 0.08;
  g.save();
  g.translate(x, y);
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.moveTo(-3.4 * k, 0);
  g.quadraticCurveTo(-3.8 * k, -6 * k * f, 0, -11.5 * k * f);
  g.quadraticCurveTo(3.8 * k, -6 * k * f, 3.4 * k, 0);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.moveTo(-2 * k, 0);
  g.quadraticCurveTo(-2.2 * k, -4 * k * f, 0, -7.5 * k * f);
  g.quadraticCurveTo(2.2 * k, -4 * k * f, 2 * k, 0);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff3c4';
  g.beginPath();
  g.ellipse(0, -1.8 * k, 0.9 * k, 2 * k * f, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
};

// p.z lifts the hero off the floor (in tiles, for jumps and slams), p.rot tips the body over (radians, around its middle),
// p.armsUp raises both arms (0 to 1), p.run swings faster, p.stars shows dizzy stars.
// While fighting: p.stance puts the fists up, p.facing (-1 or 1) is the side they face, p.jab (0 to 1) is how far
// the punching arm (p.jabSide, -1 or 1) is stretched out.
const person = (g, p, k, t) => {
  const pal = HEROES[(p.avatar | 0) % HEROES.length];
  const z = p.z || 0;
  const rot = p.rot || 0;
  const flat = Math.abs(Math.sin(rot));
  const lift = z * 40 * k - 6 * k * flat; // the body sinks a little when lying down
  const ph = t * 0.0105 * (p.run ? 1.6 : 1) + p.seed;
  const walking = p.moving && !z;
  const sw = p.carried ? Math.sin(t * 0.025 + p.seed) * 1.5 : walking ? Math.sin(ph) : 0;
  const bob = walking
    ? -Math.abs(Math.sin(ph)) * 3 * k * (p.run ? 1.3 : 1)
    : Math.sin(t * 0.003 + p.seed) * 0.8 * k;
  const up = Math.max(p.armsUp || 0, z > 0 && !rot ? 0.6 : 0);
  const lean = p.stance ? p.facing * (1 + 3 * (p.jab || 0)) * k : 0; // leans into the punch
  const tilt =
    p.run && p.moving && p.dir && !z && !rot ? Math.max(-0.2, Math.min(0.2, p.dir.x * 0.18)) : 0; // a sprinter leans forward
  const x = p.sx;
  const y = p.sy;
  p.bob = bob - lift;

  // the shadow stays on the floor: smaller when high up, wider when lying down
  const shrink = 1 / (1 + z * 0.9);
  g.fillStyle = `rgba(0,0,0,${0.4 * shrink})`;
  g.beginPath();
  g.ellipse(
    x,
    y + 12 * k,
    (10 + flat * 8 + (bob / k) * 0.3) * k * shrink,
    (3.6 + flat * 2) * k * shrink,
    0,
    0,
    Math.PI * 2
  );
  g.fill();

  g.save();
  g.translate(lean, -lift);
  if (tilt) {
    g.translate(x, y + 10 * k);
    g.rotate(tilt);
    g.translate(-x, -(y + 10 * k));
  }
  if (rot) {
    g.translate(x, y - 10 * k);
    g.rotate(rot);
    g.translate(-x, -(y - 10 * k));
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // sword on the back (the handle sticks out over the shoulder)
  g.save();
  g.translate(x + 4 * k, y - 6 * k + bob);
  g.rotate(0.7);
  g.strokeStyle = OUT;
  g.lineWidth = 1;
  g.fillStyle = '#cfd3dc';
  g.fillRect(-1.5 * k, -3 * k, 3 * k, 15 * k);
  g.strokeRect(-1.5 * k, -3 * k, 3 * k, 15 * k);
  g.fillStyle = '#d4a73a';
  g.fillRect(-4.2 * k, -4.6 * k, 8.4 * k, 2 * k);
  g.strokeRect(-4.2 * k, -4.6 * k, 8.4 * k, 2 * k);
  g.fillStyle = '#5a3a22';
  g.fillRect(-1.2 * k, -10 * k, 2.4 * k, 5.4 * k);
  g.strokeRect(-1.2 * k, -10 * k, 2.4 * k, 5.4 * k);
  g.fillStyle = '#d4a73a';
  g.beginPath();
  g.arc(0, -10.6 * k, 1.8 * k, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
  // cape
  g.fillStyle = pal.cape;
  g.beginPath();
  g.moveTo(x - 6 * k, y - 9 * k + bob);
  g.lineTo(x + 6 * k, y - 9 * k + bob);
  g.lineTo(x + 8.5 * k + sw * 2 * k, y + 7 * k);
  g.lineTo(x - 8.5 * k + sw * 2 * k, y + 7 * k);
  g.closePath();
  g.fill();
  outline(g, 1.5);
  // legs and boots
  [-1, 1].forEach((side) => {
    const s = sw * side;
    const hx = x + side * 3 * k;
    const hy = y + 2 * k + bob;
    const fx = hx + s * 4 * k;
    const fy = y + 10 * k - Math.max(0, s) * 3 * k;
    g.strokeStyle = OUT;
    g.lineWidth = 4.8 * k;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(fx, fy);
    g.stroke();
    g.strokeStyle = pal.pants;
    g.lineWidth = 3 * k;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(fx, fy);
    g.stroke();
    g.fillStyle = '#4a2c18';
    rr(g, fx - 3.2 * k, fy - 1.5 * k, 6.4 * k, 4 * k, 1.5 * k);
    g.fill();
    outline(g, 1);
  });
  // arms (they reach up when jumping or lifting, and punch when fighting)
  [-1, 1].forEach((side) => {
    if (p.grip || p.carryTarget) return; // while choking, both arms are drawn by the room (they reach the victim's throat)
    const ax = x + side * 6.5 * k;
    const ay = y - 6 * k + bob;
    let hx = x + side * 9 * k;
    let hy = y + 1 * k + bob - side * sw * 3 * k;
    hx += (x + side * 5.5 * k - hx) * up;
    hy += (y - 30 * k + bob - hy) * up;
    if (p.throwFollow) {
      const f = p.throwFollow;
      const d = p.throwDir || {x:1,y:0};
      hx += (x + (d.x*22 + side*4)*k - hx) * f;
      hy += (y + (-24 + d.y*15)*k + bob - hy) * f;
    }
    let fist = 1.9;
    if (p.stance && !p.throwFollow) {
      fist = 2.7;
      if (side === p.jabSide && p.jab > 0) {
        hx = ax + p.facing * (4 * k + 17 * k * p.jab);
        hy = ay + 2 * k;
      } else {
        hx = x + p.facing * 8 * k + side * 1.5 * k;
        hy = y - 12 * k + bob;
      } // fists up, guarding
    }
    g.strokeStyle = OUT;
    g.lineWidth = 4.6 * k;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(hx, hy);
    g.stroke();
    g.strokeStyle = pal.tunic;
    g.lineWidth = 2.8 * k;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(hx, hy);
    g.stroke();
    g.fillStyle = SKIN;
    g.beginPath();
    g.arc(hx, hy, fist * k, 0, Math.PI * 2);
    g.fill();
    if (p.stance) {
      g.lineWidth = 1.2;
      g.strokeStyle = OUT;
      g.stroke();
    }
  });
  // tunic, belt, collar
  rr(g, x - 6.5 * k, y - 9 * k + bob, 13 * k, 14 * k, 4 * k);
  g.fillStyle = pal.tunic;
  g.fill();
  outline(g, 1.5);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(x - 5.5 * k, y + 2 * k + bob, 11 * k, 2.4 * k);
  g.fillStyle = '#3a2418';
  g.fillRect(x - 6.2 * k, y - 0.5 * k + bob, 12.4 * k, 2.4 * k);
  g.fillStyle = pal.trim;
  g.fillRect(x - 1.4 * k, y - 0.9 * k + bob, 2.8 * k, 3.2 * k);
  g.beginPath();
  g.moveTo(x - 3.5 * k, y - 9 * k + bob);
  g.lineTo(x + 3.5 * k, y - 9 * k + bob);
  g.lineTo(x, y - 4.5 * k + bob);
  g.closePath();
  g.fill();
  // the head: a big round head with the hero's hair and face (a 64 x 64 picture, face centred at 32, 36)
  const hy = y - 24 * k + bob;
  if (p.head && p.head.complete && p.head.naturalWidth) {
    g.drawImage(p.head, x - 32 * k, hy - 36 * k, 64 * k, 64 * k);
  } else {
    g.fillStyle = SKIN;
    g.beginPath();
    g.arc(x, hy, 14 * k, 0, Math.PI * 2);
    g.fill();
    outline(g, 2);
  }
  if (p.choked) {
    // face goes red, sweat flies off
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.03);
    g.fillStyle = `rgba(215,20,45,${0.3 + 0.25 * pulse})`;
    g.beginPath();
    g.ellipse(x, hy + 2 * k, 13 * k, 12 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(190,235,255,0.95)';
    [-1, 1].forEach((sd, i) => {
      const u = (t * 0.004 + i * 0.5) % 1;
      g.beginPath();
      g.ellipse(
        x + sd * (14 + u * 8) * k,
        hy - (10 - u * 12) * k,
        1.6 * k,
        2.4 * k,
        0,
        0,
        Math.PI * 2
      );
      g.fill();
    });
  }
  g.lineCap = 'butt';
  g.restore();

  // dizzy stars circling the head of someone who just got hit hard
  if (p.stars) {
    const hx = x + 14 * k * Math.sin(rot);
    const hyy = y - 10 * k - 14 * k * Math.cos(rot) - lift - 30 * k;
    for (let i = 0; i < 3; i += 1) {
      const a = t * 0.007 + i * 2.1;
      const cx = hx + Math.cos(a) * 12 * k;
      const cy = hyy + Math.sin(a) * 3.5 * k;
      g.fillStyle = '#ffd76a';
      g.beginPath();
      g.moveTo(cx, cy - 3.2 * k);
      g.lineTo(cx + 1.2 * k, cy - 1.2 * k);
      g.lineTo(cx + 3.2 * k, cy);
      g.lineTo(cx + 1.2 * k, cy + 1.2 * k);
      g.lineTo(cx, cy + 3.2 * k);
      g.lineTo(cx - 1.2 * k, cy + 1.2 * k);
      g.lineTo(cx - 3.2 * k, cy);
      g.lineTo(cx - 1.2 * k, cy - 1.2 * k);
      g.closePath();
      g.fill();
      outline(g, 1);
    }
  }
};

// White speed lines and dust puffs trailing behind a sprinter (p.dir is the way they run on the screen).
const runTrail = (g, p, k, t) => {
  const len = Math.hypot(p.dir.x, p.dir.y) || 1;
  const ux = p.dir.x / len;
  const uy = (p.dir.y / len) * 0.6;
  const x = p.sx;
  const y = p.sy;
  g.save();
  g.lineCap = 'round';
  [-22, -14, -6, 3].forEach((h, j) => {
    const flick = 0.75 + 0.25 * Math.sin(t * 0.03 + j * 1.9 + p.seed);
    const L = (18 + j * 6 + 7 * Math.sin(t * 0.02 + j)) * k * flick;
    const x0 = x - ux * 7 * k;
    const y0 = y + h * k - uy * 7 * k;
    const gr = g.createLinearGradient(x0, y0, x0 - ux * L, y0 - uy * L);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = gr;
    g.lineWidth = (2.8 - j * 0.4) * k;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 - ux * L, y0 - uy * L);
    g.stroke();
  });
  for (let i = 0; i < 5; i += 1) {
    // dust kicked up from the feet
    const u = (t * 0.0035 + i / 5 + p.seed) % 1;
    g.fillStyle = `rgba(255,255,255,${(1 - u) * 0.6})`;
    g.beginPath();
    g.arc(
      x - ux * (6 + u * 30) * k,
      y + 9 * k - uy * u * 14 * k - u * 5 * k,
      (1.8 + u * 4.5) * k,
      0,
      Math.PI * 2
    );
    g.fill();
  }
  g.restore();
};

// The attacker's two arms reaching up to the victim's throat, with fists around the neck.
// Match the same rotation pivot and elevation used by person().
// Convert an anatomical point to the same screen coordinates used by person().
const carryBodyPoint = (p, k, t, localX, localY) => {
  const z = p.z || 0;
  const rot = p.rot || 0;
  const lift = z * 40 * k - 6 * k * Math.abs(Math.sin(rot));
  const ph = t * 0.0105 * (p.run ? 1.6 : 1) + p.seed;
  const bob = p.moving && !z
    ? -Math.abs(Math.sin(ph)) * 3 * k * (p.run ? 1.3 : 1)
    : Math.sin(t * 0.003 + p.seed) * 0.8 * k;
  const lean = p.stance ? p.facing * (1 + 3 * (p.jab || 0)) * k : 0;
  const tilt = p.run && p.moving && p.dir && !z && !rot
    ? Math.max(-0.2, Math.min(0.2, p.dir.x * 0.18)) : 0;
  // Rotation about the upper torso, followed by the running tilt.
  const lx = localX * k;
  const ly = (localY + 10) * k + bob;
  const rx = Math.cos(rot) * lx - Math.sin(rot) * ly;
  const ry = Math.sin(rot) * lx + Math.cos(rot) * ly - 20 * k;
  return {
    x: p.sx + lean + Math.cos(tilt) * rx - Math.sin(tilt) * ry,
    y: p.sy + 10 * k - lift + Math.sin(tilt) * rx + Math.cos(tilt) * ry,
  };
};

const carryGrip = (g, a, v, k, t) => {
  const pal = HEROES[(a.avatar | 0) % HEROES.length];
  const d = a.carryDirection || { x: 0, y: 0 };
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  [-1, 1].forEach((side) => {
    const shoulder = carryBodyPoint(a, k, t, side * 6.5, -6);
    // The two hands grip the tunic, not the head or the floor.
    const hand = carryBodyPoint(v, k, t, side * 2.5, side === -1 ? -6 : 1);
    const ex = (shoulder.x + hand.x) / 2 + (side * 4 + d.x * 3) * k;
    const ey = (shoulder.y + hand.y) / 2 + (4 + d.y * 3 + (a.windup || 0) * 4) * k;
    g.beginPath();
    g.moveTo(shoulder.x, shoulder.y);
    g.quadraticCurveTo(ex, ey, hand.x, hand.y);
    g.strokeStyle = OUT;
    g.lineWidth = 5.4 * k;
    g.stroke();
    g.strokeStyle = pal.tunic;
    g.lineWidth = 3.2 * k;
    g.stroke();
    g.fillStyle = SKIN;
    g.beginPath();
    g.arc(hand.x, hand.y, 2.9 * k, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.2);
  });
  g.restore();
};

const grip = (g, a, v, k, t) => {
  const pal = HEROES[(a.avatar | 0) % HEROES.length];
  const nx = v.sx;
  const ny = v.sy - (a.carryTarget ? 4 : 13) * k - (v.z || 0) * 40 * k + Math.sin(t * 0.03) * 1.2 * k;
  g.save();
  g.lineCap = 'round';
  [-1, 1].forEach((side) => {
    const ax = a.sx + side * 6.5 * k;
    const ay = a.sy - 6 * k;
    const hx = nx + side * (a.carryTarget ? 9 : 3.5) * k;
    const hy = ny + 1 * k;
    g.strokeStyle = OUT;
    g.lineWidth = 4.6 * k;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(hx, hy);
    g.stroke();
    g.strokeStyle = pal.tunic;
    g.lineWidth = 2.8 * k;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(hx, hy);
    g.stroke();
    g.fillStyle = SKIN;
    g.beginPath();
    g.arc(hx, hy, 2.7 * k, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.2);
  });
  g.restore();
};

// ---------------------------------------------------------------- Glutton’s Absolution
// Everything below is drawn from numbers in the person (p.bones, p.acid, p.soul, p.pillar, p.gore, p.sq, p.snake, p.scale, p.hide, p.maw, p.spit, p.burp, p.belly),
// which the game works out from the move's clock every frame. Nothing is kept between frames, so nothing can be left behind.
const BONE = '#efe8d4';
const boneLine = (g, x0, y0, x1, y1, w, k) => {
  g.strokeStyle = OUT;
  g.lineWidth = w + 1.8 * k;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.strokeStyle = BONE;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
};

// What is left of somebody after the acid: skull, ribs, spine, arms and legs (lying down when p.rot says so)
const skeleton = (g, p, k, t) => {
  const x = p.sx;
  const y = p.sy;
  const z = p.z || 0;
  const rot = p.rot || 0;
  const flat = Math.abs(Math.sin(rot));
  const lift = z * 40 * k - 6 * k * flat;
  g.save();
  g.translate(0, -lift);
  if (rot) {
    g.translate(x, y - 10 * k);
    g.rotate(rot);
    g.translate(-x, -(y - 10 * k));
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  boneLine(g, x - 3 * k, y + 2 * k, x - 4 * k, y + 10 * k, 2.4 * k, k); // legs
  boneLine(g, x + 3 * k, y + 2 * k, x + 4 * k, y + 10 * k, 2.4 * k, k);
  boneLine(g, x - 6.5 * k, y - 14 * k, x - 9.5 * k, y - 5 * k, 2.1 * k, k); // arms
  boneLine(g, x + 6.5 * k, y - 14 * k, x + 9.5 * k, y - 5 * k, 2.1 * k, k);
  boneLine(g, x, y - 18 * k, x, y + 2 * k, 2.4 * k, k); // spine
  for (let i = 0; i < 4; i += 1) {
    // ribs
    const ry0 = y - 15 * k + i * 3.4 * k;
    const rw = (7 - i * 0.9) * k;
    g.strokeStyle = OUT;
    g.lineWidth = 3.6 * k;
    g.beginPath();
    g.ellipse(x, ry0, rw, 1.9 * k, 0, 0.1, Math.PI - 0.1);
    g.stroke();
    g.strokeStyle = BONE;
    g.lineWidth = 1.7 * k;
    g.beginPath();
    g.ellipse(x, ry0, rw, 1.9 * k, 0, 0.1, Math.PI - 0.1);
    g.stroke();
  }
  // skull
  g.fillStyle = BONE;
  g.beginPath();
  g.arc(x, y - 25 * k, 6.4 * k, 0, Math.PI * 2);
  g.fill();
  outline(g, 1.5);
  rr(g, x - 3.6 * k, y - 21 * k, 7.2 * k, 4.4 * k, 1.5 * k);
  g.fill();
  outline(g, 1.2); // jaw
  g.fillStyle = '#241532';
  g.beginPath();
  g.ellipse(x - 2.4 * k, y - 26 * k, 1.7 * k, 2 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(x + 2.4 * k, y - 26 * k, 1.7 * k, 2 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(x, y - 23.6 * k);
  g.lineTo(x - 0.9 * k, y - 22 * k);
  g.lineTo(x + 0.9 * k, y - 22 * k);
  g.closePath();
  g.fill();
  g.strokeStyle = '#241532';
  g.lineWidth = 0.9 * k;
  for (let i = -1; i <= 1; i += 1) {
    g.beginPath();
    g.moveTo(x + i * 1.9 * k, y - 20.6 * k);
    g.lineTo(x + i * 1.9 * k, y - 18.8 * k);
    g.stroke();
  }
  g.restore();
};

// Glowing green acid on the bones: bubbles, drips and rising smoke
const acidFx = (g, p, k, t) => {
  const a = Math.max(0, Math.min(1, p.acid || 0));
  if (a <= 0.01) return;
  const z = p.z || 0;
  const flat = Math.abs(Math.sin(p.rot || 0));
  const cx = p.sx;
  const cy = p.sy - (z * 40 * k - 6 * k * flat) - 8 * k;
  const pulse = 0.75 + 0.25 * Math.sin(t * 0.012);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gl = g.createRadialGradient(cx, cy, 0, cx, cy, 15 * k);
  gl.addColorStop(0, `rgba(120,255,80,${0.5 * a * pulse})`);
  gl.addColorStop(1, 'rgba(120,255,80,0)');
  g.fillStyle = gl;
  g.fillRect(cx - 16 * k, cy - 16 * k, 32 * k, 32 * k);
  g.restore();
  for (let i = 0; i < 7; i += 1) {
    // smoke
    const u = (t * 0.0007 + i / 7) % 1;
    const px = cx + Math.sin(i * 3.1 + u * 5) * 6 * k + u * 4 * k;
    const py = cy - 6 * k - u * 30 * k;
    g.fillStyle = `rgba(150,205,120,${0.3 * (1 - u) * a})`;
    g.beginPath();
    g.arc(px, py, (3 + u * 5) * k, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 6; i += 1) {
    // bubbles
    const ph = (t * 0.0018 + i * 0.37) % 1;
    const bx = cx + (i - 2.5) * 3.2 * k;
    const by = cy + 3 * k - ph * 9 * k;
    g.fillStyle = `rgba(190,255,150,${(1 - ph) * 0.8 * a})`;
    g.strokeStyle = `rgba(40,120,40,${(1 - ph) * 0.8 * a})`;
    g.lineWidth = 0.8 * k;
    g.beginPath();
    g.arc(bx, by, (0.9 + (i % 3) * 0.5) * k * (ph > 0.85 ? 1.6 : 1), 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  for (let i = 0; i < 4; i += 1) {
    // drips
    const ph = (t * 0.0013 + i * 0.27) % 1;
    g.fillStyle = `rgba(140,255,90,${(1 - ph) * 0.9 * a})`;
    g.beginPath();
    g.ellipse(
      cx + (i - 1.5) * 4.6 * k,
      cy + 3 * k + ph * 11 * k,
      0.9 * k,
      1.6 * k,
      0,
      0,
      Math.PI * 2
    );
    g.fill();
  }
};

// Blood around the mouth of whoever just ate somebody
const gore = (g, p, k, t) => {
  const a = Math.max(0, Math.min(1, p.gore || 0));
  if (a <= 0.01) return;
  if ((p.maw || 0) > 0.04) return; // while the mouth is open it draws its own blood
  const mx = p.sx + (p.facing || 1) * 1.8 * k;
  const my = p.sy - 22 * k + (p.bob || 0);
  g.fillStyle = `rgba(150,10,25,${0.92 * a})`;
  g.beginPath();
  g.ellipse(mx, my, 3.4 * k, 2.3 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `rgba(30,0,8,${0.85 * a})`;
  g.beginPath();
  g.ellipse(mx, my, 1.8 * k, 1.1 * k + Math.abs(Math.sin(t * 0.03)) * 0.9 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = `rgba(190,15,35,${0.9 * a})`;
  for (let i = 0; i < 3; i += 1) {
    const ph = (t * 0.002 + i * 0.33) % 1;
    g.beginPath();
    g.ellipse(mx + (i - 1) * 2.2 * k, my + 2 * k + ph * 9 * k, 0.8 * k, 1.5 * k, 0, 0, Math.PI * 2);
    g.fill();
  }
};

// The spirit of whoever was eaten, rising out of the bones and floating off toward the sky
const ghost = (g, p, k, t) => {
  const u = Math.max(0, Math.min(1, p.soul || 0));
  const T = 40 * k;
  const alpha = Math.min(1, u / 0.12) * (1 - Math.max(0, (u - 0.8) / 0.2));
  if (alpha <= 0.01) return;
  const cx = p.sx + Math.sin(t * 0.004) * 2.2 * k;
  const cy = p.sy - 20 * k - (0.6 * u + 0.4 * u * u) * 5.4 * T;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gl = g.createRadialGradient(cx, cy - 4 * k, 0, cx, cy - 4 * k, 20 * k);
  gl.addColorStop(0, `rgba(190,230,255,${0.45 * alpha})`);
  gl.addColorStop(1, 'rgba(190,230,255,0)');
  g.fillStyle = gl;
  g.fillRect(cx - 22 * k, cy - 26 * k, 44 * k, 44 * k);
  g.restore();
  g.lineCap = 'round';
  for (let i = 0; i < 7; i += 1) {
    // faint wisps trailing below
    const o = (i - 3) * 2.6 * k;
    const sway = Math.sin(t * 0.005 + i) * 3 * k;
    g.strokeStyle = `rgba(210,238,255,${0.35 * alpha * (1 - i / 9)})`;
    g.lineWidth = (1.6 - i * 0.12) * k;
    g.beginPath();
    g.moveTo(cx + o, cy + 8 * k);
    g.quadraticCurveTo(cx + o + sway, cy + 18 * k, cx + o - sway * 0.6, cy + (24 + i * 3) * k);
    g.stroke();
  }
  const bodyG = g.createLinearGradient(0, cy - 17 * k, 0, cy + 12 * k);
  bodyG.addColorStop(0, `rgba(232,248,255,${0.85 * alpha})`);
  bodyG.addColorStop(1, 'rgba(160,205,255,0)');
  g.fillStyle = bodyG;
  g.beginPath();
  g.arc(cx, cy - 12 * k, 5.6 * k, 0, Math.PI * 2);
  g.fill(); // head
  g.beginPath(); // body with a wavy tail
  g.moveTo(cx - 6.5 * k, cy - 7 * k);
  g.lineTo(cx + 6.5 * k, cy - 7 * k);
  g.lineTo(cx + 7.5 * k, cy + 9 * k + Math.sin(t * 0.008) * 1.5 * k);
  g.quadraticCurveTo(cx + 4 * k, cy + 5 * k, cx + 1 * k, cy + 10 * k);
  g.quadraticCurveTo(
    cx - 3 * k,
    cy + 5 * k,
    cx - 7.5 * k,
    cy + 9 * k + Math.cos(t * 0.008) * 1.5 * k
  );
  g.closePath();
  g.fill();
  g.strokeStyle = `rgba(232,248,255,${0.6 * alpha})`;
  g.lineWidth = 2.6 * k; // arms raised up to the sky
  [-1, 1].forEach((s) => {
    g.beginPath();
    g.moveTo(cx + s * 6 * k, cy - 5 * k);
    g.quadraticCurveTo(cx + s * 11 * k, cy - 8 * k, cx + s * 10 * k, cy - 15 * k);
    g.stroke();
  });
  g.fillStyle = `rgba(30,50,90,${0.8 * alpha})`;
  g.beginPath();
  g.ellipse(cx - 2.2 * k, cy - 12.5 * k, 1 * k, 1.5 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(cx + 2.2 * k, cy - 12.5 * k, 1 * k, 1.5 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(cx, cy - 8.5 * k, 1 * k, 1.3 * k, 0, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 6; i += 1) {
    // sparkles
    const ph = (t * 0.0009 + i / 6) % 1;
    g.fillStyle = `rgba(255,255,255,${(1 - ph) * 0.8 * alpha})`;
    g.fillRect(cx + Math.sin(i * 5.3) * 12 * k, cy + 6 * k + ph * 20 * k, 1.5 * k, 1.5 * k);
  }
};

// A bright golden pillar of light from the top of the room down to the revived player, with halos, feathers and sparkles
const pillar = (g, p, k, t, top) => {
  const a = Math.max(0, Math.min(1, p.pillar || 0));
  if (a <= 0.01) return;
  const T = 40 * k;
  const x = p.sx;
  const feet = p.sy + 10 * k;
  const w0 = (1.15 + 0.12 * Math.sin(t * 0.01)) * T * (0.4 + 0.6 * a);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createLinearGradient(0, top, 0, feet);
  gr.addColorStop(0, `rgba(255,236,160,${0.18 * a})`);
  gr.addColorStop(0.7, `rgba(255,220,120,${0.5 * a})`);
  gr.addColorStop(1, `rgba(255,248,210,${0.85 * a})`);
  g.fillStyle = gr;
  g.fillRect(x - w0 / 2, top, w0, feet - top);
  g.fillStyle = `rgba(255,255,240,${0.5 * a})`;
  g.fillRect(x - w0 * 0.13, top, w0 * 0.26, feet - top);
  const fl = g.createRadialGradient(x, feet, 0, x, feet, 1.8 * T);
  fl.addColorStop(0, `rgba(255,240,180,${0.7 * a})`);
  fl.addColorStop(1, 'rgba(255,220,120,0)');
  g.fillStyle = fl;
  g.beginPath();
  g.ellipse(x, feet, 1.8 * T, 0.7 * T, 0, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 3; i += 1) {
    // halo rings climbing the beam
    const u = (t * 0.0006 + i / 3) % 1;
    g.strokeStyle = `rgba(255,232,150,${(1 - u) * 0.85 * a})`;
    g.lineWidth = 2.2 * k;
    g.beginPath();
    g.ellipse(
      x,
      feet - 4 * k - u * 5 * T,
      (0.95 - 0.35 * u) * T,
      (0.3 - 0.1 * u) * T,
      0,
      0,
      Math.PI * 2
    );
    g.stroke();
  }
  for (let i = 0; i < 18; i += 1) {
    // radiant specks rising
    const ph = (t * 0.0005 * (1 + (i % 3) * 0.4) + i * 0.173) % 1;
    g.fillStyle = `rgba(255,230,140,${(1 - ph) * a})`;
    g.fillRect(x + Math.sin(i * 12.9 + t * 0.002) * w0 * 0.5, feet - ph * 6 * T, 1.8 * k, 1.8 * k);
  }
  g.restore();
  for (let i = 0; i < 12; i += 1) {
    // white feathers drifting down
    const ph = (t * 0.00028 + i / 12) % 1;
    const fx = x + Math.sin(ph * 8 + i * 2.1) * T * 0.9;
    const fy = top + ph * (feet - top);
    g.save();
    g.translate(fx, fy);
    g.rotate(Math.sin(ph * 10 + i) * 0.9);
    g.globalAlpha = a * (ph > 0.92 ? (1 - ph) / 0.08 : 1);
    g.fillStyle = '#fffaf0';
    g.strokeStyle = 'rgba(200,190,160,0.9)';
    g.lineWidth = 0.7 * k;
    g.beginPath();
    g.ellipse(0, 0, 3.4 * k, 1.1 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-3.4 * k, 0);
    g.lineTo(3.4 * k, 0);
    g.stroke();
    g.restore();
  }
};

// The stretch of somebody who is eating: a squash and stretch (p.sq) plus the snake stretch (p.snake): the whole body leans toward the
// victim and grows longer. The body, the belly lump and the mouth all use this, so they stay glued together.
const bodyFx = (g, p, k) => {
  const sq = p.sq || 0;
  const sn = p.snake || 0;
  if (!sq && !sn) return;
  const f = p.facing || 1;
  const fx = p.sx;
  const fy = p.sy + 12 * k;
  g.translate(fx, fy);
  if (sn) {
    g.rotate(f * 0.55 * sn);
    g.scale(1 - 0.12 * sn, 1 + 0.5 * sn);
  } // keep in step with snakeMouth() in CommunityGame.js
  g.scale(1 + sq, 1 - sq);
  g.translate(-fx, -fy);
};

// The swallowed victim as a lump on the caster's body: slides from the neck down to the belly, glows green while it digests
// (with the skeleton showing through the skin), then comes back up for the burp.
const bellyFx = (g, p, k, t) => {
  const b = Math.max(0, Math.min(1, p.belly || 0));
  if (b < 0.02) return;
  const dg = Math.max(0, Math.min(1, p.digest || 0));
  const u = Math.max(0, Math.min(1, p.bulge || 0));
  const f = p.facing || 1;
  const cx = p.sx + f * 0.6 * k + Math.sin(t * 0.03) * 0.5 * k * dg; // it wriggles inside
  const cy = p.sy + (-15 + 13 * u) * k + (p.bob || 0);
  const rx = (2 + 5.6 * b) * k;
  const ry = (2.4 + 5.2 * b) * k;
  g.save();
  g.globalAlpha = 1;
  g.fillStyle = '#efc79e';
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.fill(); // stretched skin
  g.save();
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.clip();
  if (dg > 0.01) {
    const gl = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    gl.addColorStop(0, `rgba(130,255,90,${0.85 * dg})`);
    gl.addColorStop(1, `rgba(40,140,50,${0.7 * dg})`);
    g.fillStyle = gl;
    g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    g.strokeStyle = `rgba(239,232,212,${dg})`;
    g.lineWidth = 1.1 * k;
    g.lineCap = 'round'; // the skeleton inside
    g.beginPath();
    g.moveTo(cx, cy - ry * 0.55);
    g.lineTo(cx, cy + ry * 0.72);
    g.stroke();
    for (let i = 0; i < 3; i += 1) {
      g.beginPath();
      g.ellipse(
        cx,
        cy - ry * 0.3 + i * ry * 0.3,
        rx * (0.66 - i * 0.1),
        ry * 0.14,
        0,
        0.15,
        Math.PI - 0.15
      );
      g.stroke();
    }
    g.fillStyle = `rgba(239,232,212,${dg})`;
    g.beginPath();
    g.arc(cx, cy - ry * 0.72, ry * 0.22, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 4; i += 1) {
      // acid bubbles
      const ph = (t * 0.0016 + i * 0.27) % 1;
      g.fillStyle = `rgba(200,255,170,${(1 - ph) * 0.8 * dg})`;
      g.beginPath();
      g.arc(
        cx + (i - 1.5) * rx * 0.35,
        cy + ry * 0.6 - ph * ry * 1.1,
        (0.7 + (i % 2) * 0.4) * k,
        0,
        Math.PI * 2
      );
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,255,255,0.28)'; // shine
  g.beginPath();
  g.ellipse(cx - rx * 0.3, cy - ry * 0.35, rx * 0.22, ry * 0.3, -0.4, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.lineWidth = 1.3 * k;
  g.strokeStyle = OUT;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
};

// ---- The caster's big open mouth. Two layers: the back (dark throat and tongue) is drawn before the victim, the front (lips, teeth,
// blood, acid and flying bone shards) after, so the victim is seen inside the mouth with the teeth closing around them.
const mouthSpot = (p, k) => {
  const f = p.facing || 1;
  const lx = p.stance ? f * (1 + 3 * (p.jab || 0)) * k : 0; // the head leans into the move
  return { x: p.sx + lx + f * 1.2 * k, y: p.sy - 17 * k + (p.bob || 0), f };
};
const squashed = (g, p, k, fn) => {
  // the same stretch as the body, so the mouth stays glued to the face
  g.save();
  bodyFx(g, p, k);
  fn();
  g.restore();
};
const mawBack = (g, p, k, t) => {
  const m = Math.max(0, Math.min(1.5, p.maw || 0));
  if (m < 0.04) return;
  const { x, y } = mouthSpot(p, k);
  const w = (3.4 + 5.2 * m) * k;
  const h = (1.3 + 8.2 * m) * k;
  const cy = y + h * 0.3;
  squashed(g, p, k, () => {
    g.fillStyle = '#12000a';
    g.beginPath();
    g.ellipse(x, cy, w + 1.2 * k, h + 1.2 * k, 0, 0, Math.PI * 2);
    g.fill();
    const th = g.createRadialGradient(x, cy - h * 0.2, 0, x, cy, Math.max(w, h));
    th.addColorStop(0, '#2b0309');
    th.addColorStop(0.6, '#7a1020');
    th.addColorStop(1, '#3a050f');
    g.fillStyle = th;
    g.beginPath();
    g.ellipse(x, cy, w, h, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.ellipse(x, cy, w, h, 0, 0, Math.PI * 2);
    g.clip();
    const wob = Math.sin(t * 0.02) * 0.6 * k * m; // the tongue lolls at the bottom
    g.fillStyle = '#d2566b';
    g.beginPath();
    g.ellipse(x + wob, cy + h * 0.62, w * 0.72, h * 0.42, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(120,20,45,0.8)';
    g.lineWidth = 0.9 * k;
    g.beginPath();
    g.moveTo(x + wob, cy + h * 0.28);
    g.lineTo(x + wob, cy + h * 0.72);
    g.stroke();
    g.restore();
  });
};
const mawFront = (g, p, k, t) => {
  const m = Math.max(0, Math.min(1.5, p.maw || 0));
  const sp = p.spit || 0;
  const { x, y, f } = mouthSpot(p, k);
  const w = (3.4 + 5.2 * m) * k;
  const h = (1.3 + 8.2 * m) * k;
  const cy = y + h * 0.3;
  squashed(g, p, k, () => {
    if (m >= 0.04) {
      // teeth: a row of fangs along the top and the bottom, pointing in
      const tooth = (ang, len, wd) => {
        const bx = x + Math.cos(ang) * w;
        const by = cy + Math.sin(ang) * h;
        const tx = x + Math.cos(ang) * (w - len);
        const ty = cy + Math.sin(ang) * (h - len);
        const nx = -Math.sin(ang) * wd;
        const ny = Math.cos(ang) * wd;
        g.beginPath();
        g.moveTo(bx + nx, by + ny);
        g.lineTo(tx, ty);
        g.lineTo(bx - nx, by - ny);
        g.closePath();
        g.fillStyle = '#fbf6e6';
        g.fill();
        g.strokeStyle = 'rgba(60,20,25,0.8)';
        g.lineWidth = 0.6 * k;
        g.stroke();
      };
      const nU = 6;
      const nL = 5;
      for (let i = 0; i < nU; i += 1) {
        const fang = i === 1 || i === nU - 2;
        tooth(
          Math.PI + ((i + 0.5) / nU) * Math.PI,
          (1.3 + 1.8 * m + (fang ? 1.4 : 0)) * k,
          (fang ? 1.15 : 0.9) * k
        );
      }
      for (let i = 0; i < nL; i += 1)
        tooth(((i + 0.5) / nL) * Math.PI, (1.1 + 1.5 * m) * k, 0.85 * k);
      // lips
      g.strokeStyle = OUT;
      g.lineWidth = 1.6 * k;
      g.beginPath();
      g.ellipse(x, cy, w + 0.6 * k, h + 0.6 * k, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = '#b4485a';
      g.lineWidth = 0.9 * k;
      g.beginPath();
      g.ellipse(x, cy, w + 0.6 * k, h + 0.6 * k, 0, 0, Math.PI * 2);
      g.stroke();
      // blood on the lips and dripping off the chin
      const gr = Math.max(0, Math.min(1, p.gore || 0));
      if (gr > 0.01) {
        g.strokeStyle = `rgba(190,15,35,${0.9 * gr})`;
        g.lineWidth = 1.6 * k;
        g.beginPath();
        g.ellipse(x, cy, w + 0.9 * k, h + 0.9 * k, 0, 0.1, Math.PI - 0.1);
        g.stroke();
        g.fillStyle = `rgba(190,15,35,${0.92 * gr})`;
        for (let i = 0; i < 4; i += 1) {
          const ph = (t * 0.0021 + i * 0.27) % 1;
          g.beginPath();
          g.ellipse(
            x + (i - 1.5) * 2.6 * k,
            cy + h + (1 + ph * 11) * k,
            0.9 * k,
            1.7 * k,
            0,
            0,
            Math.PI * 2
          );
          g.fill();
        }
      }
    }
    // the burp: a green-grey cloud rolls out of the mouth
    const bp = p.burp || 0;
    if (bp > 0 && bp < 1) {
      for (let i = 0; i < 7; i += 1) {
        const r = (2.5 + bp * (5 + (i % 3) * 2.2)) * k;
        const bx = x + f * (5 + bp * (12 + i * 4.5)) * k;
        const by = cy + ((i % 4) - 1.5) * 2.4 * bp * k - bp * 7 * k;
        g.fillStyle = `rgba(150,205,110,${0.6 * (1 - bp)})`;
        g.beginPath();
        g.arc(bx, by, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = `rgba(70,120,50,${0.5 * (1 - bp)})`;
        g.lineWidth = 0.8 * k;
        g.stroke();
      }
    }
    // the spit: bone shards and acid fly out of the open mouth
    if (sp > 0 && sp < 1) {
      const sec = sp * 0.8;
      const fade = 1 - sp * sp;
      for (let i = 0; i < 9; i += 1) {
        const ang = 0.15 + (i % 5) * 0.2;
        const spd = (62 + ((i * 19) % 42)) * k;
        const bx = x + f * Math.cos(ang) * spd * sec;
        const by = cy - Math.sin(ang) * spd * sec + 0.5 * 250 * k * sec * sec;
        if (i < 5) {
          // little bones
          g.save();
          g.translate(bx, by);
          g.rotate(sec * (9 + i * 2) * f);
          g.strokeStyle = `rgba(239,232,212,${fade})`;
          g.lineWidth = 1.7 * k;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(-2.8 * k, 0);
          g.lineTo(2.8 * k, 0);
          g.stroke();
          g.fillStyle = `rgba(239,232,212,${fade})`;
          g.beginPath();
          g.arc(-3 * k, -0.7 * k, 1 * k, 0, Math.PI * 2);
          g.arc(-3 * k, 0.7 * k, 1 * k, 0, Math.PI * 2);
          g.arc(3 * k, -0.7 * k, 1 * k, 0, Math.PI * 2);
          g.arc(3 * k, 0.7 * k, 1 * k, 0, Math.PI * 2);
          g.fill();
          g.restore();
        } else {
          // acid spray
          g.fillStyle = `rgba(150,255,90,${0.9 * fade})`;
          g.beginPath();
          g.ellipse(bx, by, 1.5 * k, 1.9 * k, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = `rgba(140,255,90,${0.85 * (1 - sp)})`; // acid drool hanging off the lower lip
      for (let i = 0; i < 3; i += 1) {
        g.beginPath();
        g.ellipse(
          x + (i - 1) * 2.8 * k,
          cy + h + (1 + ((t * 0.003 + i * 0.3) % 1) * 9) * k,
          0.9 * k,
          1.8 * k,
          0,
          0,
          Math.PI * 2
        );
        g.fill();
      }
    }
  });
  if ((p.burp || 0) > 0 && p.burp < 1) {
    // the word BURP! floats up, drawn upright (not stretched)
    const bp = p.burp;
    g.save();
    g.font = `900 ${Math.round(9 * k)}px "Geist Mono", ui-monospace, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3 * k;
    g.strokeStyle = 'rgba(20,40,10,0.9)';
    g.globalAlpha = Math.min(1, (1 - bp) * 2);
    const tx = x + f * (16 + bp * 12) * k;
    const ty = y - (12 + bp * 12) * k;
    g.strokeText('BURP!', tx, ty);
    g.fillStyle = '#c8ff8a';
    g.fillText('BURP!', tx, ty);
    g.restore();
  }
};

// Draws one person: normally, or as the pile of bones the acid leaves (they cross-fade when the revival dissolves it)
const drawBody = (g, p, k, t) => {
  if ((p.hide || 0) >= 1) return; // swallowed: they are inside somebody
  const bones = Math.max(0, Math.min(1, p.bones || 0));
  const sc = p.scale == null ? 1 : p.scale;
  g.save();
  if (sc !== 1) {
    // shrinking (around the feet, or around the middle for somebody being swallowed or spat out)
    const fx = p.sx;
    const fy = p.cp ? p.sy - 9 * k - (p.z || 0) * 40 * k : p.sy + 12 * k;
    g.translate(fx, fy);
    g.scale(sc, sc);
    g.translate(-fx, -fy);
  }
  bodyFx(g, p, k); // the caster's squash and snake stretch
  if (bones < 1) {
    g.globalAlpha = bones > 0 ? 1 - bones : 1;
    person(g, p, k, t);
  }
  if (bones > 0) {
    g.globalAlpha = bones;
    skeleton(g, p, k, t);
  }
  if (p.belly > 0) bellyFx(g, p, k, t); // the swallowed lump on the caster's body
  g.restore();
  if (p.acid > 0) acidFx(g, p, k, t);
  if (p.gore > 0) gore(g, p, k, t);
};

// ---------------------------------------------------------------- roaming monsters
const MON = [
  { body: '#5bbf5f', dark: '#2c7a3a', belly: '#a6ecaa' },
  { body: '#a06ad8', dark: '#5a3a8c', belly: '#d2b0f4' },
  { body: '#e8783c', dark: '#8f3a16', belly: '#ffbb85' },
];
const MON_GLOW = ['120,255,140', '200,140,255', '255,170,90'];

// m: { sx, sy, face (-1|1), type, seed, hp, maxHp, hurt (0..1 white flash), dead (0..1 how far gone), down (true once killed), moving }
const monster = (g, m, k, t) => {
  const c = MON[m.type % MON.length];
  const x = m.sx;
  const y = m.sy;
  const dead = m.dead || 0;
  const ph = t * 0.009 + m.seed;
  const hop = m.moving && !m.down ? Math.abs(Math.sin(ph)) : 0;
  const breathe = m.moving ? 0 : Math.sin(t * 0.004 + m.seed) * 0.05;
  const bw = (27 + dead * 12 - hop * 2) * k;
  const bh = (22 - dead * 16 + hop * 3 + breathe * 22) * k;
  const lift = hop * 8 * k;
  const cy = y + 6 * k - lift - bh / 2;
  const face = m.face || 1;
  g.save();
  g.globalAlpha = dead > 0.55 ? Math.max(0, 1 - (dead - 0.55) / 0.45) : 1;
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.beginPath();
  g.ellipse(x, y + 8 * k, (13 - hop * 3) * k, 4 * k, 0, 0, Math.PI * 2);
  g.fill();
  if (!m.down) {
    [-1, 1].forEach((sd) => {
      g.fillStyle = c.dark;
      g.beginPath();
      g.ellipse(
        x + sd * 7 * k,
        y + 7 * k - (sd * Math.sin(ph) > 0 ? lift * 0.7 : 0),
        4.2 * k,
        2.6 * k,
        0,
        0,
        Math.PI * 2
      );
      g.fill();
      outline(g, 1);
    });
    g.fillStyle = '#f1e8d2';
    [-1, 1].forEach((sd) => {
      // horns
      g.beginPath();
      g.moveTo(x + sd * 3 * k, cy - bh * 0.4);
      g.lineTo(x + sd * 9 * k, cy - bh * 0.35);
      g.lineTo(x + sd * 8 * k, cy - bh / 2 - 8 * k);
      g.closePath();
      g.fill();
      outline(g, 1.2);
    });
  }
  const body = g.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
  body.addColorStop(0, c.body);
  body.addColorStop(1, c.dark);
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(x, cy, bw / 2, bh / 2, 0, 0, Math.PI * 2);
  g.fill();
  outline(g, 2);
  g.fillStyle = c.belly;
  g.globalAlpha *= 0.55;
  g.beginPath();
  g.ellipse(x, cy + bh * 0.2, bw * 0.3, bh * 0.22, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = dead > 0.55 ? Math.max(0, 1 - (dead - 0.55) / 0.45) : 1;
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(x - bw * 0.2, cy - bh * 0.28, bw * 0.12, bh * 0.08, -0.5, 0, Math.PI * 2);
  g.fill();
  [-1, 1].forEach((sd) => {
    // eyes
    const ex = x + sd * 5.6 * k + face * 1.2 * k;
    const ey = cy - bh * 0.12;
    if (m.down) {
      g.strokeStyle = OUT;
      g.lineWidth = 1.8 * k;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(ex - 2.6 * k, ey - 2.6 * k);
      g.lineTo(ex + 2.6 * k, ey + 2.6 * k);
      g.moveTo(ex + 2.6 * k, ey - 2.6 * k);
      g.lineTo(ex - 2.6 * k, ey + 2.6 * k);
      g.stroke();
      return;
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(ex, ey, 4 * k, 4.6 * k, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.2);
    g.fillStyle = OUT;
    g.beginPath();
    g.arc(ex + face * 1.4 * k, ey + 0.6 * k, 2 * k, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.8 * k;
    g.lineCap = 'round'; // angry brows
    g.beginPath();
    g.moveTo(ex - 4 * k, ey + (sd < 0 ? -6 : -3.5) * k);
    g.lineTo(ex + 4 * k, ey + (sd < 0 ? -3.5 : -6) * k);
    g.stroke();
  });
  if (!m.down) {
    // mouth with fangs
    const my = cy + bh * 0.24;
    g.fillStyle = '#2a0a14';
    g.beginPath();
    g.ellipse(x + face * k, my, 6 * k, (3 + hop * 2) * k, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 1.2);
    g.fillStyle = '#fff';
    [-1, 1].forEach((sd) => {
      g.beginPath();
      g.moveTo(x + face * k + sd * 4 * k, my - 2.6 * k);
      g.lineTo(x + face * k + sd * 1.8 * k, my - 2.6 * k);
      g.lineTo(x + face * k + sd * 3 * k, my + 1.6 * k);
      g.closePath();
      g.fill();
    });
  }
  if (m.hurt > 0) {
    // white flash when hit
    g.fillStyle = `rgba(255,255,255,${0.75 * m.hurt})`;
    g.beginPath();
    g.ellipse(x, cy, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    g.fill();
  }
  if (!m.down && m.hp < m.maxHp) {
    // health pips
    for (let i = 0; i < m.maxHp; i += 1) {
      const px = x - (m.maxHp * 7 * k) / 2 + i * 7 * k;
      g.fillStyle = i < m.hp ? '#e0344a' : '#3a2a44';
      g.fillRect(px, cy - bh / 2 - 15 * k, 6 * k, 3 * k);
      g.strokeStyle = OUT;
      g.lineWidth = 1;
      g.strokeRect(px, cy - bh / 2 - 15 * k, 6 * k, 3 * k);
    }
  }
  g.restore();
};

const backOut = (u) => {
  const x = Math.min(1, Math.max(0, u)) - 1;
  return 1 + 2.70158 * x * x * x + 1.70158 * x * x;
};

// A big power-up title in the style of Zombie Tsunami: a slanted dark band with speed lines, and chrome 3D lettering that zooms in.
// o: { rx, ry, rw, rh, k, age (ms since it started), title, tag (small orange word), sub (small line under the band) }
export const drawBanner = (g, o) => {
  const { rx, ry, rw, rh, k, age, title, tag, sub } = o;
  const LIFE = 2100;
  if (age < 0 || age > LIFE) return;
  const open = Math.min(1, age / 140);
  const pop = backOut(age / 300);
  const out = age > 1750 ? (age - 1750) / (LIFE - 1750) : 0;
  const cx = rx + rw / 2 - out * out * rw * 1.3; // slides away at the end
  const cy = ry + rh * 0.4;
  const bandH = rh * 0.34;
  const W = rw * 1.3;
  const fam = '"Geist Mono", ui-monospace, monospace';
  g.save();
  g.beginPath();
  g.rect(rx, ry, rw, rh);
  g.clip();
  g.fillStyle = `rgba(10,0,10,${0.4 * Math.min(1, age / 120) * (1 - out)})`;
  g.fillRect(rx, ry, rw, rh);
  g.translate(cx, cy);
  g.rotate(-0.11);
  g.scale(1, open);
  const top = -bandH / 2;
  const bot = bandH / 2;
  const edge = () => {
    g.beginPath();
    g.moveTo(-W, top + 0.07 * bandH);
    g.lineTo(W, top - 0.07 * bandH);
    g.lineTo(W, bot + 0.03 * bandH);
    g.lineTo(-W, bot - 0.05 * bandH);
    g.closePath();
  };
  edge();
  const bg = g.createLinearGradient(0, top, 0, bot);
  bg.addColorStop(0, 'rgba(18,6,30,0.95)');
  bg.addColorStop(0.5, 'rgba(78,22,36,0.93)');
  bg.addColorStop(1, 'rgba(18,6,30,0.95)');
  g.fillStyle = bg;
  g.fill();
  g.save();
  edge();
  g.clip();
  g.lineCap = 'round';
  for (let i = 0; i < 32; i += 1) {
    // speed lines rushing through the band
    const y = top + ((i * 0.754877) % 1) * bandH;
    const len = (0.18 + ((i * 7) % 5) * 0.09) * rw;
    const x = W - ((i * 0.31 + age * (0.0009 + (i % 4) * 0.0004)) % 1) * (2 * W + len);
    g.strokeStyle = `rgba(255,255,255,${0.16 + ((i % 3) / 2) * 0.28})`;
    g.lineWidth = (1 + (i % 3) * 0.8) * k;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = '#ff5a48';
  g.lineWidth = 2.5 * k;
  g.beginPath();
  g.moveTo(-W, top + 0.07 * bandH);
  g.lineTo(W, top - 0.07 * bandH);
  g.moveTo(-W, bot - 0.05 * bandH);
  g.lineTo(W, bot + 0.03 * bandH);
  g.stroke();

  // chrome lettering
  g.save();
  g.font = `900 100px ${fam}`;
  const m100 = g.measureText(title).width;
  const fs = Math.min(100 * ((rw * 0.8) / m100), bandH * 0.78);
  g.font = `900 ${fs}px ${fam}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.transform(1, 0, -0.2, 1, 0, 0); // slant
  const sc = 1 + 1.7 * (1 - pop) * (1 - pop) * (pop < 1 ? 1 : 0);
  g.scale(sc, sc);
  g.globalAlpha = Math.min(1, age / 80);
  const depth = Math.max(4, Math.round(fs * 0.11));
  for (let d = depth; d >= 1; d -= 1) {
    g.fillStyle = d > depth * 0.5 ? '#07163f' : '#0c2a73';
    g.fillText(title, d * 0.55, d * 0.9);
  }
  g.lineWidth = Math.max(4, fs * 0.09);
  g.strokeStyle = '#07163f';
  g.strokeText(title, 0, 0);
  const ch = g.createLinearGradient(0, -fs * 0.5, 0, fs * 0.5);
  ch.addColorStop(0, '#ffffff');
  ch.addColorStop(0.38, '#a9e2ff');
  ch.addColorStop(0.5, '#3d86ea');
  ch.addColorStop(0.62, '#1b3fa3');
  ch.addColorStop(0.82, '#6fc8ff');
  ch.addColorStop(1, '#eaf9ff');
  g.fillStyle = ch;
  g.fillText(title, 0, 0);
  if (tag) {
    // the small orange word in the corner (like SUPER on Super Ninja)
    g.save();
    g.translate(-(m100 * fs) / 200 + fs * 0.15, -fs * 0.56);
    g.rotate(-0.1);
    g.font = `900 ${fs * 0.3}px ${fam}`;
    g.textAlign = 'left';
    g.lineWidth = Math.max(3, fs * 0.06);
    g.strokeStyle = '#5a1400';
    g.strokeText(tag, 0, 0);
    g.fillStyle = '#ffb000';
    g.fillText(tag, 0, 0);
    g.restore();
  }
  g.restore();
  if (sub && age > 250) {
    g.font = `700 ${Math.round(11 * k)}px ${fam}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(14,8,24,0.95)';
    g.strokeText(sub, 0, bot + 14 * k);
    g.fillStyle = '#f4e9cc';
    g.fillText(sub, 0, bot + 14 * k);
  }
  g.restore();
};

// White speed lines rushing past the room while I sprint (dir = the way I run, px/py = where I am on screen).
export const drawRunLines = (g, o) => {
  const { rx, ry, rw, rh, k, t, dir, px, py, amt } = o;
  const len = Math.hypot(dir.x, dir.y) || 1;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const vx = -uy;
  const vy = ux;
  const R = Math.hypot(rw, rh);
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  g.save();
  g.beginPath();
  g.rect(rx, ry, rw, rh);
  g.clip();
  g.lineCap = 'round';
  for (let i = 0; i < 26; i += 1) {
    const v = (((i * 0.618034) % 1) - 0.5) * R;
    const u = (i * 0.371 + t * 0.0012 * (0.8 + (i % 5) * 0.2)) % 1;
    const along = (0.5 - u) * R;
    const x0 = cx + ux * along + vx * v;
    const y0 = cy + uy * along + vy * v;
    const fade = Math.max(0, Math.min(1, (Math.hypot(x0 - px, y0 - py) - 70 * k) / (90 * k)));
    if (fade > 0) {
      const L = (34 + (i % 4) * 22) * k;
      const gr = g.createLinearGradient(x0, y0, x0 + ux * L, y0 + uy * L);
      gr.addColorStop(0, `rgba(255,255,255,${0.5 * amt * fade})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = gr;
      g.lineWidth = (1.2 + (i % 3) * 0.7) * k;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + ux * L, y0 + uy * L);
      g.stroke();
    }
  }
  g.restore();
};

// Draws the whole room into the box (rx, ry, rw, rh). The caller has already clipped to the box.
// Extra inputs: s.monsters (roaming monsters), s.focus ({ mx, my, z, amt }: darkens everything but a spot, used by the choke).
// Extra person fields: dir ({x, y}, which way a runner runs), grip (id of the victim this person is choking), choked (true for the victim).
// s: { rx, ry, rw, rh, cam, vcols, vrows, t, light, fx:[{x,y,age,kind:'slam'|'ko'|'hit'}], people:[{id,mx,my,moving,run,z,rot,armsUp,stars,stance,facing,jab,jabSide,seed,self,avatar,name,head}] }
export const renderWorld = (g, art, s) => {
  const { rx, ry, rw, rh, cam, t, people } = s;
  const { T, cols, rows, wallTop } = art;
  const k = T / 40;
  const bossRoom = s.mapId === 'boss';
  const sx = (x) => rx + (x - cam.x) * T;
  const sy = (y) => ry + (y - cam.y) * T;
  const inBox = (x, y, w, h) => !(x > rx + rw || x + w < rx || y > ry + rh || y + h < ry);

  g.fillStyle = '#120c1c';
  g.fillRect(rx, ry, rw, rh);

  const lights = [];
  if (bossRoom) {
    drawBossArena(g, {
      sx,
      sy,
      T,
      cols,
      rows,
      wallTop,
      cam,
      vcols: s.vcols,
      vrows: s.vrows,
      t,
      lights,
    });
  } else {
    // floor
    const c0 = Math.max(0, Math.floor(cam.x));
    const c1 = Math.min(cols, Math.ceil(cam.x + s.vcols));
    const r0 = Math.max(0, Math.floor(cam.y));
    const r1 = Math.min(rows, Math.ceil(cam.y + s.vrows));
    for (let r = r0; r < r1; r += 1) {
      for (let c = c0; c < c1; c += 1) {
        const x0 = Math.round(sx(c));
        const y0 = Math.round(sy(r));
        g.drawImage(
          art.floor[hash2(c, r) % art.floor.length],
          x0,
          y0,
          Math.round(sx(c + 1)) - x0,
          Math.round(sy(r + 1)) - y0
        );
      }
    }

    // carpet and things on the floor
    const rg = art.rug;
    g.drawImage(art.rugC, sx(rg.x), sy(rg.y), rg.w * T, rg.h * T);
    art.decals.forEach((d) => {
      const x = sx(d.x);
      const y = sy(d.y);
      if (inBox(x - T, y - T, T * 2, T * 2)) drawDecal(g, d, x, y, T);
    });

    // back wall, with live torch flames
    const wallH = Math.ceil(wallTop * T);
    g.drawImage(art.wall, sx(0), sy(0), cols * T, wallH);
    const torchFlames = [3, 9, 15, 21, 27, 33];
    torchFlames.forEach((tx, i) => {
      const fx = sx(tx);
      const fy = sy(0) + wallH * 0.55;
      if (fx > rx - T && fx < rx + rw + T) {
        flame(g, fx, fy, k, t, i);
        lights.push({ x: fx, y: fy - 4 * k, r: 5.2, a: 0.95, c: '255,150,60', warm: 0.26, i });
      }
    });
  }

  // side and bottom walls, with a soft shadow on the floor next to them
  const edge = 0.3 * T;
  const ao = (x, y, w, h, x0, y0, x1, y1) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(0,0,0,0.4)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
  };
  ao(sx(0), sy(wallTop), 0.8 * T, (rows - wallTop) * T, sx(0), 0, sx(0) + 0.8 * T, 0);
  ao(
    sx(cols) - 0.8 * T,
    sy(wallTop),
    0.8 * T,
    (rows - wallTop) * T,
    sx(cols),
    0,
    sx(cols) - 0.8 * T,
    0
  );
  ao(sx(0), sy(rows) - 0.8 * T, cols * T, 0.8 * T, 0, sy(rows), 0, sy(rows) - 0.8 * T);
  g.fillStyle = bossRoom ? '#302126' : '#2a2039';
  g.fillRect(sx(0) - 6, sy(0), edge + 6, rows * T);
  g.fillRect(sx(cols) - edge, sy(0), edge + 6, rows * T);
  g.fillRect(sx(0), sy(rows) - edge, cols * T, edge + 6);
  g.fillStyle = '#4a3d63';
  g.fillRect(sx(0) + edge - 2, sy(wallTop), 2, (rows - wallTop) * T);
  g.fillRect(sx(cols) - edge, sy(wallTop), 2, (rows - wallTop) * T);
  g.fillRect(sx(0), sy(rows) - edge, cols * T, 2);

  // furniture and people, back to front
  const drawables = [];
  art.furniture.forEach((f, i) => {
    const sp = art.sprites[i];
    const x = sx(f.x);
    const y = sy(f.y + f.h) - sp.h;
    if (!inBox(x, y, sp.w, sp.h)) return;
    drawables.push({
      y: sy(f.y + f.h),
      draw: () => {
        g.fillStyle = 'rgba(0,0,0,0.38)';
        g.beginPath();
        g.ellipse(x + sp.w / 2, y + sp.h - 1, sp.w * 0.54, 0.2 * T, 0, 0, Math.PI * 2);
        g.fill();
        g.drawImage(sp.c, x, y, sp.w, sp.h);
        sp.lights.forEach((L, j) =>
          lights.push({
            x: x + L.fx * sp.w,
            y: y + L.fy * sp.h,
            r: L.r,
            a: 0.8,
            c: L.c,
            warm: 0.2,
            i: i * 3 + j,
          })
        );
      },
    });
  });
  const list = people.map((p) => ({ ...p, sx: sx(p.mx), sy: sy(p.my) }));
  // Presentation only: follow the carrier's displayed position, not a second
  // interpolated network position. Ease changes of direction on every client.
  const carryVisuals = art.carryVisuals || (art.carryVisuals = new Map());
  const carryingNow = new Set();
  list.forEach((a) => {
    if (!a.carryTarget) return;
    const v = list.find((p) => p.id === a.carryTarget && p.carried);
    if (!v) return;
    carryingNow.add(v.id);
    const d = a.dir || { x: 0, y: 0 };
    const len = Math.hypot(d.x, d.y);
    const old = carryVisuals.get(v.id);
    const visual = old && old.carrier === a.id ? old : { carrier: a.id, x: 0, y: 0, at: t };
    const blend = 1 - Math.exp(-Math.max(0, Math.min(50, t - visual.at)) / 90);
    if (len > 0.001) {
      visual.x += (d.x / len - visual.x) * blend;
      visual.y += (d.y / len - visual.y) * blend;
    }
    visual.at = t;
    carryVisuals.set(v.id, visual);
    a.carryDirection = visual;
    const liftProgress = Math.max(0, Math.min(1, (v.z || 0) / 0.95));
    // Offset the whole carried sprite toward the walk direction, then use
    // its actual torso transform for both hands. No physics changes.
    v.sx += (a.sx - v.sx) * liftProgress + visual.x * 9 * k * liftProgress;
    v.sy += (a.sy - v.sy) * liftProgress + visual.y * 7 * k * liftProgress;
    visual.ox = visual.x * 9 * k * liftProgress;
    visual.oy = visual.y * 7 * k * liftProgress;
    visual.releasedAt = null;
  });
  // Fade the small visual carry offset at release instead of snapping back.
  carryVisuals.forEach((visual, id) => {
    if (carryingNow.has(id)) return;
    const p = list.find((o) => o.id === id);
    if (!p || !(p.z > 0) || p.carried) { carryVisuals.delete(id); return; }
    if (visual.releasedAt == null) visual.releasedAt = t;
    const fade = Math.max(0, 1 - (t - visual.releasedAt) / 100);
    if (!fade) { carryVisuals.delete(id); return; }
    p.sx += visual.ox * fade;
    p.sy += visual.oy * fade;
  });
  list.forEach((p) => {
    if (p.run && p.moving && p.dir && !p.z)
      drawables.push({ y: p.sy - 0.5, draw: () => runTrail(g, p, k, t) }); // white speed lines behind a sprinter
    const eater = p.eaten ? list.find((o) => o.id === p.eaten) : null; // somebody being swallowed is drawn in front of the eater's throat but behind the teeth
    drawables.push({ y: eater ? eater.sy + 0.5 : p.sy + (p.carried ? 0.6 : 0), draw: () => drawBody(g, p, k, t) });
    if ((p.maw || 0) > 0.04 || p.spit > 0 || p.burp > 0) {
      // the open mouth: back layer, then (after the victim) the front layer
      drawables.push({ y: p.sy + 0.2, draw: () => mawBack(g, p, k, t) });
      drawables.push({ y: p.sy + 0.9, draw: () => mawFront(g, p, k, t) });
    }
    const hot = p.grip || p.choked || p.gore > 0.3 || p.belly > 0.3; // the two in an ultimate are lit up brightly so you can see them
    const acid = (p.acid > 0.3 && !p.pillar) || p.digest > 0.3; // green light from the acid (and from the caster's belly while it digests)
    const col = p.pillar
      ? '255,225,140'
      : acid
        ? '130,255,90'
        : hot
          ? '255,130,130'
          : '255,205,140';
    const big = p.pillar || hot || acid;
    lights.push({
      x: p.sx,
      y: p.sy - 10 * k,
      r: p.pillar ? 7.5 : big ? 6.5 : p.self ? 5.4 : 2.8,
      a: big ? 1 : p.self ? 0.92 : 0.8,
      c: col,
      warm: big ? 0.18 : p.self ? 0.1 : 0.05,
      i: 0,
    });
  });
  list.forEach((p) => {
    if (!p.grip && !p.carryTarget) return;
    const v = list.find((o) => o.id === (p.grip || p.carryTarget));
    if (v) drawables.push({ y: Math.max(p.sy, v.sy) + (p.carryTarget ? 1.2 : 0.5), draw: () => p.carryTarget ? carryGrip(g, p, v, k, t) : grip(g, p, v, k, t) });
  });
  (s.monsters || []).forEach((m) => {
    const mm = { ...m, sx: sx(m.mx), sy: sy(m.my) };
    if (!inBox(mm.sx - 2 * T, mm.sy - 2 * T, 4 * T, 4 * T)) return;
    drawables.push({ y: mm.sy, draw: () => monster(g, mm, k, t) });
    if (!m.down)
      lights.push({
        x: mm.sx,
        y: mm.sy - 8 * k,
        r: 2.4,
        a: 0.7,
        c: MON_GLOW[m.type % MON_GLOW.length],
        warm: 0.14,
        i: m.seed * 5,
      });
  });
  drawables.sort((a, b) => a.y - b.y);
  drawables.forEach((d) => d.draw());
  // a light with a bad number would crash the canvas, so those are thrown away
  for (let i = lights.length - 1; i >= 0; i -= 1) {
    const L = lights[i];
    if (!Number.isFinite(L.x) || !Number.isFinite(L.y) || !Number.isFinite(L.r))
      lights.splice(i, 1);
  }

  // lighting: darkness with soft holes at every light, then a warm glow on top
  const lg = s.light.getContext('2d');
  lg.setTransform(art.dpr, 0, 0, art.dpr, 0, 0);
  lg.globalCompositeOperation = 'source-over';
  lg.clearRect(0, 0, rw, rh);
  lg.fillStyle = bossRoom ? 'rgba(25,5,8,0.46)' : 'rgba(9,5,20,0.6)';
  lg.fillRect(0, 0, rw, rh);
  lg.globalCompositeOperation = 'destination-out';
  const flick = (L) =>
    1 + Math.sin(t * 0.013 + L.i * 1.7) * 0.05 + Math.sin(t * 0.031 + L.i) * 0.03;
  lights.forEach((L) => {
    const x = L.x - rx;
    const y = L.y - ry;
    const rad = L.r * T * flick(L);
    const gr = lg.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(0,0,0,${L.a})`);
    gr.addColorStop(0.45, `rgba(0,0,0,${L.a * 0.6})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    lg.fillStyle = gr;
    lg.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  });
  g.drawImage(s.light, rx, ry, rw, rh);
  g.globalCompositeOperation = 'lighter';
  lights.forEach((L) => {
    const rad = L.r * T * 0.8 * flick(L);
    const gr = g.createRadialGradient(L.x, L.y, 0, L.x, L.y, rad);
    gr.addColorStop(0, `rgba(${L.c},${L.warm})`);
    gr.addColorStop(1, `rgba(${L.c},0)`);
    g.fillStyle = gr;
    g.fillRect(L.x - rad, L.y - rad, rad * 2, rad * 2);
  });
  // drifting dust in the torch light
  for (let i = 0; i < 16; i += 1) {
    const mx = (((i * 7.3 + t * 0.00007 * (1 + (i % 3))) % cols) + cols) % cols;
    const my =
      (((i * 5.1 + Math.sin(t * 0.0004 + i) * 0.5 - t * 0.00005 * (1 + (i % 2))) % rows) + rows) %
      rows;
    const dx = sx(mx);
    const dy = sy(my);
    if (dx > rx && dx < rx + rw && dy > ry && dy < ry + rh) {
      g.fillStyle = `rgba(255,220,170,${0.18 + 0.12 * Math.sin(t * 0.002 + i)})`;
      g.fillRect(dx, dy, 1.6 * k, 1.6 * k);
    }
  }
  g.globalCompositeOperation = 'source-over';

  // vignette
  const vg = g.createRadialGradient(
    rx + rw / 2,
    ry + rh / 2,
    rh * 0.4,
    rx + rw / 2,
    ry + rh / 2,
    Math.max(rw, rh) * 0.72
  );
  vg.addColorStop(0, 'rgba(5,2,12,0)');
  vg.addColorStop(1, 'rgba(5,2,12,0.55)');
  g.fillStyle = vg;
  g.fillRect(rx, ry, rw, rh);

  // choke focus: everything except the two fighters goes dark and red, with lines bursting from the throat
  if (s.focus && s.focus.amt > 0.01) {
    const f = s.focus;
    const fx0 = sx(f.mx);
    const fy0 = sy(f.my) - 14 * k - (f.z || 0) * 40 * k;
    const dark = g.createRadialGradient(fx0, fy0, 1.2 * T, fx0, fy0, 4.6 * T);
    const dk = f.dark || '25,0,10';
    const gc = f.glow || '255,50,70';
    dark.addColorStop(0, `rgba(${dk},0)`);
    dark.addColorStop(1, `rgba(${dk},${0.72 * f.amt})`);
    g.fillStyle = dark;
    g.fillRect(rx, ry, rw, rh);
    const pulse = 0.65 + 0.35 * Math.sin(t * 0.02);
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(fx0, fy0, 0, fx0, fy0, 2.6 * T);
    glow.addColorStop(0, `rgba(${gc},${0.4 * f.amt * pulse})`);
    glow.addColorStop(1, `rgba(${gc},0)`);
    g.fillStyle = glow;
    g.fillRect(fx0 - 3 * T, fy0 - 3 * T, 6 * T, 6 * T);
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'round';
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2 + t * 0.0006;
      const ph = (t * 0.004 + i * 0.37) % 1;
      const r0 = (0.7 + ph * 1.2) * T;
      const r1 = r0 + (0.35 + (i % 3) * 0.12) * T;
      g.strokeStyle =
        i % 2
          ? `rgba(${gc},${(1 - ph) * 0.8 * f.amt})`
          : `rgba(255,255,255,${(1 - ph) * 0.7 * f.amt})`;
      g.lineWidth = (1 + (i % 3) * 0.6) * k;
      g.beginPath();
      g.moveTo(fx0 + Math.cos(ang) * r0, fy0 + Math.sin(ang) * r0 * 0.8);
      g.lineTo(fx0 + Math.cos(ang) * r1, fy0 + Math.sin(ang) * r1 * 0.8);
      g.stroke();
    }
  }

  // Glutton’s Absolution: the rising soul and the golden light, drawn over the darkness so they glow (kept inside the room)
  list.forEach((p) => {
    if (!(p.soul > 0) && !(p.pillar > 0)) return;
    g.save();
    g.beginPath();
    g.rect(rx, ry, rw, rh);
    g.clip();
    if (p.pillar > 0) pillar(g, p, k, t, ry);
    if (p.soul > 0) ghost(g, p, k, t);
    g.restore();
  });

  // slam impacts: a shock ring, dust, a white flash and the word SLAM!, drawn over the darkness so they pop
  (s.fx || []).forEach((f) => {
    const age = f.age;
    const kind = f.kind || 'slam';
    if (kind === 'hit') {
      // a quick burst of rays on every jab
      if (age < 0 || age > 0.3) return;
      const hu = age / 0.3;
      const hx = sx(f.x);
      const hy = sy(f.y) - 14 * k;
      g.save();
      g.lineCap = 'round';
      for (let i = 0; i < 8; i += 1) {
        const ang = (i / 8) * Math.PI * 2 + 0.2;
        g.strokeStyle = i % 2 ? `rgba(255,215,106,${1 - hu})` : `rgba(255,255,255,${1 - hu})`;
        g.lineWidth = 3.2 * k * (1 - hu) + 0.8;
        g.beginPath();
        g.moveTo(hx + Math.cos(ang) * (6 + hu * 8) * k, hy + Math.sin(ang) * (6 + hu * 8) * k);
        g.lineTo(hx + Math.cos(ang) * (12 + hu * 16) * k, hy + Math.sin(ang) * (12 + hu * 16) * k);
        g.stroke();
      }
      g.restore();
      return;
    }
    if (age < 0 || age > 0.9) return;
    const word = kind === 'ko' ? 'K.O.!' : 'SLAM!';
    const u = age / 0.9;
    const x = sx(f.x);
    const y = sy(f.y) + 10 * k;
    g.save();
    if (age < 0.14) {
      const gr = g.createRadialGradient(x, y - 6 * k, 0, x, y - 6 * k, 46 * k);
      gr.addColorStop(0, `rgba(255,255,255,${0.85 * (1 - age / 0.14)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - 46 * k, y - 52 * k, 92 * k, 92 * k);
    }
    g.strokeStyle = `rgba(241,232,210,${0.8 * (1 - u)})`;
    g.lineWidth = 3.5 * k * (1 - u) + 1;
    g.beginPath();
    g.ellipse(x, y, (8 + u * 70) * k, (3 + u * 26) * k, 0, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 9; i += 1) {
      const ang = (i / 9) * Math.PI * 2 + 0.3;
      const dist = u * 42 * k;
      g.fillStyle = `rgba(205,190,165,${0.55 * (1 - u)})`;
      g.beginPath();
      g.arc(
        x + Math.cos(ang) * dist,
        y + Math.sin(ang) * dist * 0.4 - u * 10 * k,
        (4 + u * 7) * k,
        0,
        Math.PI * 2
      );
      g.fill();
    }
    g.font = `900 ${Math.round(24 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.translate(x, y - 56 * k - age * 30 * k);
    g.rotate(-0.08);
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.55 : 1.15 - Math.min(0.15, (age - 0.12) * 0.4);
    g.scale(pop, pop);
    g.globalAlpha = Math.min(1, (1 - u) * 2.2);
    g.lineWidth = 6;
    g.strokeStyle = OUT;
    g.strokeText(word, 0, 0);
    g.fillStyle = '#ffd76a';
    g.fillText(word, 0, 0);
    g.restore();
  });

  // names, on top of the darkness so they are always readable
  g.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  list.forEach((p) => {
    const ny = p.sy - 60 * k + (p.bob || 0);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(14,8,24,0.9)';
    g.strokeText(p.name, p.sx, ny);
    g.fillStyle = p.self ? '#ffd76a' : '#f1e8d2';
    g.fillText(p.name, p.sx, ny);
  });
};
