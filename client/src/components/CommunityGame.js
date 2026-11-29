import React, { useEffect, useRef, useState } from 'react';
import './CommunityGame.css';
import { chatClient } from '../utils/communitySupabase';
import { avatarSvg, AVATAR_COUNT } from './avatars';

// The room is a fixed-size box (in tiles). Everybody sees the same room and nobody can leave it.
const VCOLS = 15;    // the box you look through, in tiles (stays this size)
const VROWS = 11;
const WCOLS = 36;    // the whole map, in tiles (much bigger than the box)
const WROWS = 24;
const SPEED = 4;     // tiles per second
const SEND_MS = 200; // position updates per player: 5 per second
const R = 0.3;       // player radius in tiles
const BUBBLE_MS = 7000;
const MAX_TEXT = 80;

// Furniture in tile coordinates (x, y, width, height). Players can't walk through it.
const FURNITURE = [
  { x: 3, y: 1, w: 3.2, h: 1.3, kind: 'sofa' },
  { x: 12, y: 1, w: 3.2, h: 1.3, kind: 'sofa' },
  { x: 24, y: 1, w: 3.2, h: 1.3, kind: 'sofa' },
  { x: 1, y: 7, w: 1.2, h: 1.2, kind: 'box' },
  { x: WCOLS - 1.4, y: 6, w: 1.0, h: 1.8, kind: 'box' },
  { x: WCOLS - 1.4, y: 15, w: 1.0, h: 1.8, kind: 'box' },
  { x: 15, y: 9, w: 5, h: 2.2, kind: 'box' },
  { x: 5, y: 13, w: 2.4, h: 1.0, kind: 'sofa' },
  { x: 26, y: 12, w: 3.2, h: 1.3, kind: 'sofa' },
  { x: 2, y: WROWS - 3.2, w: 2.4, h: 2.0, kind: 'box' },
  { x: 14, y: WROWS - 2.4, w: 4, h: 1.2, kind: 'box' },
  { x: WCOLS - 4.5, y: WROWS - 3.5, w: 2.6, h: 2.0, kind: 'box' },
];

const KEYS = {
  w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
// Everything that arrives from other visitors is cleaned before it is drawn.
const safeName = (v) => String(v || '').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 24) || 'guest';
const safeAvatar = (v) => { const n = parseInt(v, 10); return n >= 0 && n < AVATAR_COUNT ? n : 0; };
const safeText = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_TEXT);

// Sounds are made with the browser's audio API, so there are no files to load.
// Browsers only allow audio after a click or key press, so it starts on the first key.
const makeAudio = () => {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return { ctx, buf };
};

const playStep = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 700 + Math.random() * 400;
  filter.Q.value = 0.9;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.14, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.08);
};

const playBump = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.28, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.18);
};

// A stable number per player, so everybody's walk cycle is slightly different.
const seedOf = (id) => {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 628) / 100;
};

const blocked = (x, y) =>
  x < R || y < R || x > WCOLS - R || y > WROWS - R ||
  FURNITURE.some((f) => x + R > f.x && x - R < f.x + f.w && y + R > f.y && y - R < f.y + f.h);

const spawn = () => {
  for (let i = 0; i < 80; i += 1) {
    const x = WCOLS * (0.1 + Math.random() * 0.8);
    const y = WROWS * (0.1 + Math.random() * 0.8);
    if (!blocked(x, y)) return { x, y };
  }
  return { x: WCOLS / 2, y: WROWS / 2 };
};

// Works out how big a tile is and where the room sits. The chat is on the left, so the room lives on the right.
const measure = (d) => {
  d.w = window.innerWidth;
  d.h = window.innerHeight;
  d.tile = Math.floor(clamp(Math.min((d.w * 0.30) / VCOLS, (d.h - 220) / VROWS), 24, 46));
  d.ox = Math.round(d.w - VCOLS * d.tile - d.w * 0.06);
  d.oy = Math.round((d.h - VROWS * d.tile) / 2 + d.h * 0.03);
};

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
};

// Breaks a message into lines that fit a pixel width (also splits very long words).
const wrap = (ctx, text, maxW, maxLines) => {
  const lines = [];
  let line = '';
  Array.from(text).forEach((ch) => {
    if (ctx.measureText(line + ch).width > maxW && line) {
      const cut = line.lastIndexOf(' ');
      if (ch !== ' ' && cut > 0) {
        lines.push(line.slice(0, cut));
        line = line.slice(cut + 1) + ch;
      } else {
        lines.push(line);
        line = ch === ' ' ? '' : ch;
      }
    } else {
      line += ch;
    }
  });
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = `${cut[maxLines - 1].slice(0, -1)}…`;
    return cut;
  }
  return lines;
};

const CommunityGame = ({ active, name, avatar, onClose }) => {
  const canvasRef = useRef(null);
  const identity = useRef({ name, avatar });
  identity.current = { name, avatar };
  const world = useRef(null);
  if (!world.current) {
    world.current = {
      id: `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
      dim: { w: 0, h: 0, tile: 40, ox: 0, oy: 0 },
      me: null,
      others: new Map(), // positions are stored as fractions of the room (0 to 1)
      say: new Map(),    // chat bubbles: id -> { text, until }
      keys: new Set(),
      channel: null,
      subscribed: false,
      cam: { x: 0, y: 0, init: false },
      audio: null,
      stepTimer: 0,
      stuck: false,
      lastSent: 0,
      sent: { x: null, y: null },
    };
  }
  const [focused, setFocused] = useState(false);
  const [online, setOnline] = useState(0);
  const [layout, setLayout] = useState({ cx: 0, cy: 0, top: 0, right: 0 });
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 900px)').matches);

  // The game only runs on wide screens.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Place me in the room before anything connects.
  useEffect(() => {
    if (!active || !wide) return;
    const w = world.current;
    if (!w.me) w.me = spawn();
  }, [active, wide]);

  // Live connection: who is here (presence), where they are and what they say (broadcast). Nothing is saved.
  useEffect(() => {
    if (!chatClient || !active || !wide) return undefined;
    const w = world.current;
    const channel = chatClient.channel('community-world', {
      config: { broadcast: { self: false }, presence: { key: w.id } },
    });
    w.channel = channel;

    w.track = () => {
      const { name: n, avatar: a } = identity.current;
      if (w.subscribed && n && w.me) {
        channel.track({ name: n, avatar: a, x: w.me.x / WCOLS, y: w.me.y / WROWS });
      }
    };

    channel.on('broadcast', { event: 'pos' }, ({ payload }) => {
      if (!payload || payload.id === w.id) return;
      const p = w.others.get(payload.id);
      if (!p) return; // wait until we know who they are
      p.tx = clamp(num(payload.x, p.tx), 0, 1);
      p.ty = clamp(num(payload.y, p.ty), 0, 1);
    });

    channel.on('broadcast', { event: 'say' }, ({ payload }) => {
      if (!payload || payload.id === w.id || !w.others.has(payload.id)) return;
      const text = safeText(payload.text);
      if (text) w.say.set(payload.id, { text, until: performance.now() + BUBBLE_MS });
    });

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const ids = Object.keys(state);
      setOnline(ids.length);
      ids.forEach((id) => {
        if (id === w.id) return;
        const list = state[id] || [];
        const meta = list[list.length - 1] || {};
        const existing = w.others.get(id);
        if (existing) {
          existing.name = safeName(meta.name);
          existing.avatar = safeAvatar(meta.avatar);
        } else {
          const x = clamp(num(meta.x, 0.5), 0.02, 0.98);
          const y = clamp(num(meta.y, 0.5), 0.02, 0.98);
          w.others.set(id, { x, y, tx: x, ty: y, name: safeName(meta.name), avatar: safeAvatar(meta.avatar) });
        }
      });
      Array.from(w.others.keys()).forEach((id) => {
        if (!state[id]) { w.others.delete(id); w.say.delete(id); }
      });
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') { w.subscribed = true; w.track(); }
    });

    return () => {
      w.subscribed = false;
      w.channel = null;
      w.track = null;
      w.others.clear();
      w.say.clear();
      chatClient.removeChannel(channel);
    };
  }, [active, wide]);

  // Join (or update) once a name is chosen.
  useEffect(() => {
    const w = world.current;
    if (w.track) w.track();
  }, [name, avatar, active, wide]);

  // The chat announces each message it sends; it shows above my head and goes out to everyone else.
  useEffect(() => {
    if (!active || !wide) return undefined;
    const w = world.current;
    const onSay = (e) => {
      const text = safeText(e.detail && e.detail.text);
      if (!text || !identity.current.name) return;
      w.say.set(w.id, { text, until: performance.now() + BUBBLE_MS });
      if (w.channel && w.subscribed) {
        w.channel.send({ type: 'broadcast', event: 'say', payload: { id: w.id, text } });
      }
    };
    window.addEventListener('community-say', onSay);
    return () => window.removeEventListener('community-say', onSay);
  }, [active, wide]);

  // Draw and move, every frame.
  useEffect(() => {
    if (!active || !wide) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = world.current;
    const d = w.dim;
    const colors = { fg: '#111', bg: '#fff', muted: '#888', line: '#ddd' };
    const images = new Map();
    let colorsAt = -1e9;
    let last = performance.now();
    let raf = 0;

    const resize = () => {
      measure(d);
      canvas.width = Math.round(d.w * dpr);
      canvas.height = Math.round(d.h * dpr);
      const rw = VCOLS * d.tile;
      const rh = VROWS * d.tile;
      setLayout({ cx: d.ox + rw / 2, cy: d.oy + rh / 2, top: d.oy, right: d.w - (d.ox + rw) });
    };
    resize();
    window.addEventListener('resize', resize);

    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      const get = (v, fallback) => cs.getPropertyValue(v).trim() || fallback;
      colors.fg = get('--text-heading', colors.fg);
      colors.bg = get('--bg', colors.bg);
      colors.muted = get('--text-muted', colors.muted);
      colors.line = get('--border', colors.line);
    };

    const imageFor = (id) => {
      const key = `${id}-${colors.fg}-${colors.bg}`;
      let img = images.get(key);
      if (!img) {
        if (images.size > 48) images.clear();
        img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSvg(id, colors.fg, colors.bg, 72))}`;
        images.set(key, img);
      }
      return img;
    };

    const frame = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (t - colorsAt > 500) { readColors(); colorsAt = t; }
      const T = d.tile;
      const k = T / 40; // everything drawn scales with the tile size

      // Move me (only with a name, and only while the game has the keyboard)
      const me = w.me;
      const { name: myName, avatar: myAvatar } = identity.current;
      if (me && myName) {
        let dx = (w.keys.has('right') ? 1 : 0) - (w.keys.has('left') ? 1 : 0);
        let dy = (w.keys.has('down') ? 1 : 0) - (w.keys.has('up') ? 1 : 0);
        if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
        const px = me.x;
        const py = me.y;
        if (dx || dy) {
          const nx = me.x + dx * SPEED * dt;
          if (!blocked(nx, me.y)) me.x = nx;
          const ny = me.y + dy * SPEED * dt;
          if (!blocked(me.x, ny)) me.y = ny;
        }
        const moved = me.x !== px || me.y !== py;
        w.meMoving = moved;
        if (moved) {
          w.stuck = false;
          w.stepTimer += dt;
          if (w.stepTimer > 0.3) { w.stepTimer = 0; playStep(w.audio); }
        } else {
          w.stepTimer = 0.2; // the next step sounds quickly after you start walking
          if ((dx || dy) && !w.stuck) { w.stuck = true; playBump(w.audio); } // pushing into a wall or furniture
          if (!dx && !dy) w.stuck = false;
        }
        if (w.channel && w.subscribed && t - w.lastSent > SEND_MS &&
            (Math.abs(me.x - (w.sent.x ?? -9)) > 0.01 || Math.abs(me.y - (w.sent.y ?? -9)) > 0.01)) {
          w.lastSent = t;
          w.sent = { x: me.x, y: me.y };
          w.channel.send({
            type: 'broadcast',
            event: 'pos',
            payload: { id: w.id, x: +(me.x / WCOLS).toFixed(4), y: +(me.y / WROWS).toFixed(4) },
          });
        }
      }

      // Ease other players toward where they last said they were
      const ease = Math.min(1, dt * 10);
      w.others.forEach((p) => { p.x += (p.tx - p.x) * ease; p.y += (p.ty - p.y) * ease; });

      // ---- Camera: follows me inside the big map ----
      const tcx = me ? clamp(me.x - VCOLS / 2, 0, WCOLS - VCOLS) : (WCOLS - VCOLS) / 2;
      const tcy = me ? clamp(me.y - VROWS / 2, 0, WROWS - VROWS) : (WROWS - VROWS) / 2;
      const cam = w.cam;
      if (!cam.init) { cam.x = tcx; cam.y = tcy; cam.init = true; }
      const ck = Math.min(1, dt * 8);
      cam.x += (tcx - cam.x) * ck;
      cam.y += (tcy - cam.y) * ck;

      // ---- Draw ----
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, d.w, d.h);

      const rx = d.ox;
      const ry = d.oy;
      const rw = VCOLS * T;
      const rh = VROWS * T;
      const sx = (x) => rx + (x - cam.x) * T; // map tiles -> screen pixels
      const sy = (y) => ry + (y - cam.y) * T;

      // Everything inside the box is clipped to it
      ctx.save();
      ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();

      ctx.fillStyle = colors.bg;
      ctx.fillRect(rx, ry, rw, rh);

      // Grid
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.line;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      for (let c = Math.floor(cam.x); c <= Math.ceil(cam.x + VCOLS); c += 1) { ctx.moveTo(sx(c) + 0.5, ry); ctx.lineTo(sx(c) + 0.5, ry + rh); }
      for (let r = Math.floor(cam.y); r <= Math.ceil(cam.y + VROWS); r += 1) { ctx.moveTo(rx, sy(r) + 0.5); ctx.lineTo(rx + rw, sy(r) + 0.5); }
      ctx.stroke();
      ctx.globalAlpha = 1;

      // The map's outer wall
      ctx.lineWidth = 3;
      ctx.strokeStyle = colors.muted;
      ctx.strokeRect(sx(0) - 1.5, sy(0) - 1.5, WCOLS * T + 3, WROWS * T + 3);
      ctx.lineWidth = 1;

      // Furniture
      FURNITURE.forEach((f) => {
        const fx = sx(f.x);
        const fy = sy(f.y);
        const fw = f.w * T;
        const fh = f.h * T;
        if (fx > rx + rw || fx + fw < rx || fy > ry + rh || fy + fh < ry) return;
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = colors.fg;
        roundRect(ctx, fx, fy + 5, fw, fh, 8); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = colors.bg;
        ctx.strokeStyle = colors.line;
        roundRect(ctx, fx + 0.5, fy + 0.5, fw - 1, fh - 1, 8); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = colors.fg;
        if (f.kind === 'sofa') {
          roundRect(ctx, fx + 3, fy + 3, fw - 6, fh * 0.38, 6); ctx.fill();
        } else {
          roundRect(ctx, fx + 4, fy + 4, fw - 8, fh - 8, 6); ctx.fill();
        }
        ctx.globalAlpha = 1;
      });

      ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';

      // People, back to front
      const people = Array.from(w.others.entries()).map(([id, p]) => ({
        id,
        seed: seedOf(id),
        x: sx(p.x * WCOLS),
        y: sy(p.y * WROWS),
        moving: Math.abs(p.tx - p.x) * WCOLS > 0.03 || Math.abs(p.ty - p.y) * WROWS > 0.03,
        name: p.name, avatar: p.avatar, self: false,
      }));
      if (me && myName) {
        people.push({ id: w.id, seed: seedOf(w.id), x: sx(me.x), y: sy(me.y), moving: !!w.meMoving, name: myName, avatar: myAvatar, self: true });
      }
      people.sort((a, b) => a.y - b.y);

      people.forEach((p) => {
        // Walk cycle: legs and arms swing, and the whole body bobs up and down. Standing still it breathes.
        const ph = t * 0.0105 + p.seed;
        const sw = p.moving ? Math.sin(ph) : 0;
        const bob = p.moving ? -Math.abs(Math.sin(ph)) * 3 * k : Math.sin(t * 0.003 + p.seed) * 0.8 * k;

        // shadow
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = colors.fg;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 12 * k, (9 + (bob / k) * 0.3) * k, 3.5 * k, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;

        ctx.strokeStyle = colors.fg;
        ctx.lineCap = 'round';
        // legs
        ctx.lineWidth = 3 * k;
        [-1, 1].forEach((side) => {
          const s = sw * side;
          ctx.beginPath();
          ctx.moveTo(p.x + side * 3 * k, p.y + 2 * k + bob);
          ctx.lineTo(p.x + side * 3 * k + s * 4 * k, p.y + 11 * k - Math.max(0, s) * 3 * k);
          ctx.stroke();
        });
        // arms
        ctx.lineWidth = 2.5 * k;
        [-1, 1].forEach((side) => {
          ctx.beginPath();
          ctx.moveTo(p.x + side * 6 * k, p.y - 6 * k + bob);
          ctx.lineTo(p.x + side * 8.5 * k, p.y + 1 * k + bob - side * sw * 3 * k);
          ctx.stroke();
        });
        // torso
        ctx.fillStyle = colors.fg;
        roundRect(ctx, p.x - 6 * k, p.y - 9 * k + bob, 12 * k, 13 * k, 4 * k); ctx.fill();
        // head: the avatar picked in the chat
        const hx = p.x;
        const hy = p.y - 24 * k + bob;
        const hr = 14 * k;
        ctx.save();
        ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = colors.bg;
        ctx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
        const img = imageFor(p.avatar);
        if (img.complete && img.naturalWidth) ctx.drawImage(img, hx - hr, hy - hr, hr * 2, hr * 2);
        ctx.restore();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = colors.fg;
        ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.stroke();
        ctx.lineCap = 'butt';
        // name
        ctx.fillStyle = p.self ? colors.fg : colors.muted;
        ctx.fillText(p.name, p.x, p.y - 46 * k + bob);
      });
      ctx.restore();

      // Soft edges: the box fades out at its sides
      const fd = T * 0.8;
      const fade = (x0, y0, x1, y1, ax, ay, aw, ah) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(0,0,0,0.95)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(ax, ay, aw, ah);
      };
      ctx.globalCompositeOperation = 'destination-out';
      fade(0, ry, 0, ry + fd, rx, ry, rw, fd);
      fade(0, ry + rh, 0, ry + rh - fd, rx, ry + rh - fd, rw, fd);
      fade(rx, 0, rx + fd, 0, rx, ry, fd, rh);
      fade(rx + rw, 0, rx + rw - fd, 0, rx + rw - fd, ry, fd, rh);
      ctx.globalCompositeOperation = 'source-over';

      // Chat bubbles on top, kept inside the box
      ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
      people.forEach((p) => {
        const s = w.say.get(p.id);
        if (!s) return;
        const left = s.until - t;
        if (left <= 0) { w.say.delete(p.id); return; }
        if (p.x < rx || p.x > rx + rw || p.y < ry || p.y > ry + rh) return;
        const lines = wrap(ctx, s.text, 160, 3);
        const lh = 14;
        const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
        const bh = lines.length * lh + 10;
        const bx = clamp(p.x - bw / 2, rx + 2, rx + rw - bw - 2);
        const by = Math.max(ry + 2, p.y - 46 * k - 12 - bh);
        ctx.globalAlpha = Math.min(1, left / 500);
        ctx.fillStyle = colors.bg;
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 1;
        roundRect(ctx, bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = colors.fg;
        ctx.textAlign = 'left';
        lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 5 + (i + 1) * lh - 4));
        ctx.textAlign = 'center';
        ctx.globalAlpha = 1;
      });

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (w.audio) { w.audio.ctx.close(); w.audio = null; }
      window.removeEventListener('resize', resize);
      w.keys.clear();
    };
  }, [active, wide]);

  const setKey = (e, down) => {
    const w = world.current;
    if (down) {
      if (!w.audio) w.audio = makeAudio();
      if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
    }
    const dir = KEYS[e.key.toLowerCase()];
    if (!dir) return;
    e.preventDefault();
    if (down) world.current.keys.add(dir); else world.current.keys.delete(dir);
  };

  // Clicking inside the room starts the game; clicking anywhere else closes the chat and goes back to the site.
  const insideRoom = (e) => {
    const d = world.current.dim;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return x >= d.ox && x <= d.ox + VCOLS * d.tile && y >= d.oy && y <= d.oy + VROWS * d.tile;
  };
  const handleDown = (e) => { if (!insideRoom(e)) { e.preventDefault(); if (onClose) onClose(); } };
  const handleMove = (e) => { e.currentTarget.style.cursor = insideRoom(e) ? 'pointer' : 'default'; };

  if (!chatClient || !wide) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`game-canvas${focused ? '' : ' is-blurred'}`}
        tabIndex={0}
        aria-label="Roaming room: click, then use WASD or the arrow keys"
        onMouseDown={handleDown}
        onMouseMove={handleMove}
        onKeyDown={(e) => setKey(e, true)}
        onKeyUp={(e) => setKey(e, false)}
        onFocus={() => setFocused(true)}
        onBlur={() => { world.current.keys.clear(); setFocused(false); }}
      />
      <div className="game-head" style={{ top: layout.top - 34, right: layout.right }}>
        <span>{online} online</span>
        <span>wasd / arrows to move</span>
      </div>
      {!focused && (
        <div className="game-hint" aria-hidden="true" style={{ left: layout.cx, top: layout.cy }}>
          {name ? (
            <>
              click to play <span className="game-dot">·</span>
              {['W', 'A', 'S', 'D'].map((c) => <kbd key={c} className="game-key">{c}</kbd>)}
            </>
          ) : 'pick a name in the chat to play'}
        </div>
      )}
    </>
  );
};

export default CommunityGame;