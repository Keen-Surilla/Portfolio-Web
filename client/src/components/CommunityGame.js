import React, { useEffect, useRef, useState } from 'react';
import './CommunityGame.css';
import { chatClient } from '../utils/communitySupabase';
import { avatarSvg, AVATAR_COUNT } from './avatars';
import { makeArt, renderWorld } from '../utils/gameArt';

// The room is a fixed-size box (in tiles). Everybody sees the same room and nobody can leave it.
const VCOLS = 15;    // the box you look through, in tiles (stays this size)
const VROWS = 11;
const WCOLS = 36;    // the whole map, in tiles (much bigger than the box)
const WROWS = 24;
const SPEED = 4;     // tiles per second
const SPEED_RUN = 6.8; // hold Shift
const JUMP_MS = 600;   // Space
const JUMP_H = 0.8;    // how high a jump goes, in tiles
const NEAR = 1.7;      // how close (tiles) you must be to someone to attack them
const SLAM_CD = 4000;  // wait between your own attacks
const SEND_MS = 200; // position updates per player: 5 per second
const R = 0.3;       // player radius in tiles
const BUBBLE_MS = 7000;
const MAX_TEXT = 80;

const WALL = 2;      // the brick wall along the top of the map, in tiles

// Furniture in tile coordinates (x, y, width, height of its footprint). Players can't walk through it.
// `look` picks how gameArt.js paints it; it is drawn taller than its footprint so it stands up off the floor.
const FURNITURE = [
  // along the back wall
  { x: 3.6, y: 2, w: 2.4, h: 0.7, look: 'shelf' },
  { x: 9.4, y: 2, w: 2.4, h: 0.7, look: 'shelf' },
  { x: 13, y: 2, w: 1.8, h: 0.7, look: 'weapons' },
  { x: 21.6, y: 2, w: 1.8, h: 0.7, look: 'weapons' },
  { x: 24.8, y: 2, w: 2, h: 0.7, look: 'shelf' },
  { x: 30.6, y: 2, w: 2.2, h: 0.7, look: 'shelf' },
  // the feast table at the end of the red carpet, and its bench
  { x: 15.5, y: 10, w: 5, h: 1.6, look: 'table' },
  { x: 15.9, y: 12.4, w: 4.2, h: 0.9, look: 'bench' },
  // the rest of the room
  { x: 5, y: 11, w: 3.4, h: 1.5, look: 'altar' },
  { x: 27, y: 13, w: 3.6, h: 1.6, look: 'chests' },
  { x: 27, y: 19, w: 3.4, h: 0.9, look: 'bench' },
  { x: 1.2, y: 6, w: 2, h: 1.4, look: 'barrels' },
  { x: 1, y: 15, w: 1, h: 0.8, look: 'barrel' },
  { x: 34.4, y: 6, w: 1, h: 1.5, look: 'crate' },
  { x: 2.2, y: 20, w: 1, h: 1.5, look: 'crate' },
  { x: 14, y: 21.4, w: 2, h: 1.4, look: 'barrels' },
];

const KEYS = {
  w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  shift: 'run',
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
// Everything that arrives from other visitors is cleaned before it is drawn.
const safeName = (v) => String(v || '').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 24) || 'guest';
const safeAvatar = (v) => { const n = parseInt(v, 10); return n >= 0 && n < AVATAR_COUNT ? n : 0; };
const safeText = (v) => String(v || '').replace(/\p{Cc}/gu, '').trim().slice(0, MAX_TEXT);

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

const playJump = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(260, t);
  osc.frequency.exponentialRampToValueAtTime(560, t + 0.12);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.1, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.16);
};

// The slam: a deep thud with a crack of noise on top.
const playSlam = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110, t);
  osc.frequency.exponentialRampToValueAtTime(26, t + 0.4);
  const g1 = a.ctx.createGain();
  g1.gain.setValueAtTime(0.55, t);
  g1.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  osc.connect(g1); g1.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.45);
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const g2 = a.ctx.createGain();
  g2.gain.setValueAtTime(0.4, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  src.connect(g2); g2.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.1);
};

// A short, hard thump for every jab.
const playPunch = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.09);
  const g1 = a.ctx.createGain();
  g1.gain.setValueAtTime(0.32, t);
  g1.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  osc.connect(g1); g1.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.12);
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const g2 = a.ctx.createGain();
  g2.gain.setValueAtTime(0.22, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  src.connect(g2); g2.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.07);
};

// A stable number per player, so everybody's walk cycle is slightly different.
const seedOf = (id) => {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 628) / 100;
};

const EDGE = 0.6;  // how close you can get to the side and bottom walls
const blocked = (x, y) =>
  x < EDGE || y < WALL + 0.35 || x > WCOLS - EDGE || y > WROWS - EDGE ||
  FURNITURE.some((f) => x + R > f.x && x - R < f.x + f.w && y + R > f.y && y - R < f.y + f.h);

const spawn = () => {
  for (let i = 0; i < 80; i += 1) {
    const x = WCOLS * (0.1 + Math.random() * 0.8);
    const y = WROWS * (0.1 + Math.random() * 0.8);
    if (!blocked(x, y)) return { x, y };
  }
  return { x: WCOLS / 2, y: WROWS / 2 };
};

const lerp = (a, b, u) => a + (b - a) * u;
const ease = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };

const JAB_N = 6;                       // a flurry of six jabs
const jabAt = (k) => 0.372 + 0.18 * k; // when jab number k lands (the last one is the knock-out punch)

// Starts a fight move. `kind` is 'slam' or 'jab' (picked at random by the attacker).
// Every player runs the same animation from the same numbers, so everybody sees the same thing.
// The ATTACKER runs up to the victim; the victim stays where they are until they get hit.
const beginFight = (w, kind, a, v, ax, ay, vx, vy, now) => {
  let dx = vx - ax;
  let dy = vy - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
  // where the attacker stops: right in front of the victim
  let px = len < 0.85 ? ax : vx - dx * 0.85;
  let py = len < 0.85 ? ay : vy - dy * 0.85;
  if (blocked(px, py)) { px = ax; py = ay; }
  // where the victim ends up
  let fx = kind === 'slam' ? px + dx * 1.1 : vx + dx * 1.2;
  let fy = kind === 'slam' ? py + dy * 1.1 : vy + dy * 1.2;
  if (blocked(fx, fy)) { fx = vx; fy = vy; }
  w.slams.push({
    kind, a, v, start: now, dur: kind === 'slam' ? 2600 : 3000,
    ax, ay, vx, vy, px, py, fx, fy, dx, dy, sgn: dx >= 0 ? 1 : -1, hit: false, hits: 0,
  });
};

const POSE = { z: 0, rot: 0, armsUp: 0, stars: false, moving: false, run: false };

// Where somebody in a fight is, how high, how tipped over (tt = seconds since it began).
const fightPose = (s, id, tt) => {
  const dashing = tt < 0.3;
  const du = ease(tt / 0.3);
  const q = (Math.PI / 2) * s.sgn;

  if (id === s.a) { // the attacker dashes up to the victim, then attacks
    const base = { ...POSE, mx: dashing ? lerp(s.ax, s.px, du) : s.px, my: dashing ? lerp(s.ay, s.py, du) : s.py, moving: dashing, run: dashing, facing: s.sgn };
    if (s.kind === 'slam') { // arms go up to lift, then come down
      const up = tt < 0.95 ? ease((tt - 0.35) / 0.3) : tt < 1.1 ? 1 - ease((tt - 0.95) / 0.15) : 0;
      return { ...base, armsUp: up };
    }
    let jab = 0;
    let side = -1;
    if (tt >= 0.3 && tt < 0.3 + 0.18 * JAB_N) {
      const ph = (tt - 0.3) / 0.18;
      const k = Math.floor(ph);
      jab = Math.sin(Math.PI * Math.min(1, (ph - k) * 1.25));
      side = k % 2 ? 1 : -1;
    }
    return { ...base, stance: tt >= 0.2 && tt < 1.8, jab, jabSide: side };
  }

  // the victim
  if (s.kind === 'slam') {
    const H = 1.1;
    if (tt < 0.3) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < 0.95) { // grabbed, lifted overhead and turned sideways
      const u = ease((tt - 0.3) / 0.65);
      return { ...POSE, mx: lerp(s.vx, s.px, u), my: lerp(s.vy, s.py + 0.02, u), z: H * u, rot: q * u + Math.sin(tt * 24) * 0.06 * u, armsUp: 0.6 * u };
    }
    if (tt < 1.1) { // thrown down in front of the attacker
      const u = (tt - 0.95) / 0.15;
      const u2 = u * u;
      return { ...POSE, mx: lerp(s.px, s.fx, u2), my: lerp(s.py + 0.02, s.fy, u2), z: H * (1 - u2), rot: q, armsUp: 0.6 * (1 - u) };
    }
    if (tt < 2.15) { // lying there, dizzy
      const b = tt - 1.1;
      return { ...POSE, mx: s.fx, my: s.fy, z: b < 0.25 ? 0.18 * Math.sin((Math.PI * b) / 0.25) : 0, rot: q, stars: tt > 1.3 };
    }
    const u = ease((tt - 2.15) / 0.4); // getting back up
    return { ...POSE, mx: s.fx, my: s.fy, rot: q * (1 - u) };
  }

  // jab flurry: every hit shoves the victim back a little; the last one sends them flying
  const last = jabAt(JAB_N - 1);
  if (tt < last) {
    const n = tt < jabAt(0) ? 0 : Math.min(JAB_N - 1, Math.floor((tt - jabAt(0)) / 0.18) + 1);
    const pulse = n > 0 ? Math.max(0, 1 - (tt - jabAt(n - 1)) / 0.12) : 0;
    const push = 0.05 * n + 0.12 * pulse;
    return { ...POSE, mx: s.vx + s.dx * push, my: s.vy + s.dy * push, rot: s.sgn * 0.16 * pulse };
  }
  const sx0 = s.vx + s.dx * 0.25;
  const sy0 = s.vy + s.dy * 0.25;
  if (tt < last + 0.45) { // knocked off their feet
    const u = (tt - last) / 0.45;
    return { ...POSE, mx: lerp(sx0, s.fx, ease(u)), my: lerp(sy0, s.fy, ease(u)), z: 0.5 * Math.sin(Math.PI * u), rot: q * ease(u) };
  }
  if (tt < 2.6) { // lying there, dizzy
    const b = tt - last - 0.45;
    return { ...POSE, mx: s.fx, my: s.fy, z: b < 0.2 ? 0.1 * Math.sin((Math.PI * b) / 0.2) : 0, rot: q, stars: tt > last + 0.65 };
  }
  const u = ease((tt - 2.6) / 0.4); // getting back up
  return { ...POSE, mx: s.fx, my: s.fy, rot: q * (1 - u) };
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
      jumpAt: -1e9,      // when I last jumped
      slams: [],         // slams in progress: everybody runs the same animation
      slamBy: new Map(), // who slammed last (stops spam from other visitors)
      fx: [],            // impact effects
      lastSlam: -1e9,
      shakeUntil: 0,
      shakeAmp: 0,
      target: null,      // the visitor close enough to slam, if any
      wantJump: false,
      wantSlam: false,
    };
  }
  const [focused, setFocused] = useState(false);
  const [online, setOnline] = useState(0);
  const [layout, setLayout] = useState({ cx: 0, cy: 0, top: 0, right: 0, w: 0, h: 0 });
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
      p.run = payload.r === 1;
    });

    channel.on('broadcast', { event: 'jump' }, ({ payload }) => {
      const p = payload && w.others.get(payload.id);
      const now = performance.now();
      if (p && now - (p.jumpAt || -1e9) > JUMP_MS) p.jumpAt = now;
    });

    channel.on('broadcast', { event: 'fight' }, ({ payload }) => {
      if (!payload) return;
      const a = payload.id;
      const v = payload.v;
      if (a === v || !w.others.has(a) || (v !== w.id && !w.others.has(v))) return;
      if (w.slams.some((q) => q.a === a || q.v === a || q.a === v || q.v === v)) return; // somebody is already busy
      const now = performance.now();
      if (now - (w.slamBy.get(a) || -1e9) < 1500) return;
      w.slamBy.set(a, now);
      const ax = clamp(num(payload.ax, 0), 0, WCOLS);
      const ay = clamp(num(payload.ay, 0), 0, WROWS);
      // if I'm the one being hit, my own position is the truth
      const vx = v === w.id && w.me ? w.me.x : clamp(num(payload.vx, ax), 0, WCOLS);
      const vy = v === w.id && w.me ? w.me.y : clamp(num(payload.vy, ay), 0, WROWS);
      beginFight(w, payload.k === 'jab' ? 'jab' : 'slam', a, v, ax, ay, vx, vy, now);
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
    const images = new Map();
    let art = null;                              // the cached artwork, rebuilt when the tile size changes
    const light = document.createElement('canvas'); // scratch canvas for the lighting
    let last = performance.now();
    let raf = 0;

    const resize = () => {
      measure(d);
      canvas.width = Math.round(d.w * dpr);
      canvas.height = Math.round(d.h * dpr);
      const rw = VCOLS * d.tile;
      const rh = VROWS * d.tile;
      light.width = Math.max(1, Math.round(rw * dpr));
      light.height = Math.max(1, Math.round(rh * dpr));
      art = null;
      setLayout({ cx: d.ox + rw / 2, cy: d.oy + rh / 2, top: d.oy, right: d.w - (d.ox + rw), w: rw, h: rh });
    };
    resize();
    window.addEventListener('resize', resize);

    // The head of each hero (hair and face) is the avatar picked in the chat, as a picture with a see-through background.
    const imageFor = (id) => {
      let img = images.get(id);
      if (!img) {
        img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSvg(id, '', '', 128))}`;
        images.set(id, img);
      }
      return img;
    };

    const frame = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const T = d.tile;
      const k = T / 40; // everything drawn scales with the tile size
      if (!art) art = makeArt({ tile: T, dpr, furniture: FURNITURE, cols: WCOLS, rows: WROWS, wallTop: WALL });

      // Move me (only with a name, and only while the game has the keyboard)
      if (w.me && !(Number.isFinite(w.me.x) && Number.isFinite(w.me.y))) w.me = spawn(); // never let a bad number break the room
      const me = w.me;
      const { name: myName, avatar: myAvatar } = identity.current;
      if (me && myName) {
        let dx = (w.keys.has('right') ? 1 : 0) - (w.keys.has('left') ? 1 : 0);
        let dy = (w.keys.has('down') ? 1 : 0) - (w.keys.has('up') ? 1 : 0);
        const locked = w.slams.some((q) => q.a === w.id || q.v === w.id); // can't walk during a slam
        if (locked) { dx = 0; dy = 0; }
        if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
        const running = w.keys.has('run');
        const speed = running ? SPEED_RUN : SPEED;
        const px = me.x;
        const py = me.y;
        if (dx || dy) {
          const nx = me.x + dx * speed * dt;
          if (!blocked(nx, me.y)) me.x = nx;
          const ny = me.y + dy * speed * dt;
          if (!blocked(me.x, ny)) me.y = ny;
        }
        const moved = me.x !== px || me.y !== py;
        w.meMoving = moved;
        if (moved) {
          w.stuck = false;
          w.stepTimer += dt;
          if (w.stepTimer > (running ? 0.2 : 0.3)) { w.stepTimer = 0; playStep(w.audio); }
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
            payload: { id: w.id, x: +(me.x / WCOLS).toFixed(4), y: +(me.y / WROWS).toFixed(4), r: running && moved ? 1 : 0 },
          });
        }

        // Jump (Space)
        if (w.wantJump && !locked && t - w.jumpAt > JUMP_MS) {
          w.jumpAt = t;
          playJump(w.audio);
          if (w.channel && w.subscribed) w.channel.send({ type: 'broadcast', event: 'jump', payload: { id: w.id } });
        }
        w.wantJump = false;

        // Attack (E): only possible when somebody is close enough, so the prompt only shows then
        w.target = null;
        if (!locked && t - w.lastSlam > SLAM_CD) {
          let best = NEAR;
          w.others.forEach((p, id) => {
            if (w.slams.some((q) => q.a === id || q.v === id)) return;
            const dd = Math.hypot(p.x * WCOLS - me.x, p.y * WROWS - me.y);
            if (dd < best) { best = dd; w.target = id; }
          });
        }
        if (w.wantSlam && w.target) {
          const p = w.others.get(w.target);
          const vx = p.x * WCOLS;
          const vy = p.y * WROWS;
          const kind = Math.random() < 0.5 ? 'slam' : 'jab'; // the move is random
          beginFight(w, kind, w.id, w.target, me.x, me.y, vx, vy, t);
          w.lastSlam = t;
          if (w.channel && w.subscribed) {
            w.channel.send({
              type: 'broadcast',
              event: 'fight',
              payload: { id: w.id, v: w.target, k: kind, ax: +me.x.toFixed(3), ay: +me.y.toFixed(3), vx: +vx.toFixed(3), vy: +vy.toFixed(3) },
            });
          }
          w.target = null;
        }
        w.wantSlam = false;
      } else {
        w.target = null;
      }

      // Ease other players toward where they last said they were
      const follow = Math.min(1, dt * 10);
      w.others.forEach((p) => { p.x += (p.tx - p.x) * follow; p.y += (p.ty - p.y) * follow; });

      // Fights in progress: the impacts (shake, sparks, sound), and putting everybody where they ended up
      const settle = (id, x, y) => {
        if (id === w.id) {
          if (w.me) { w.me.x = x; w.me.y = y; }
          w.sent = { x: null, y: null }; // tell everybody where I ended up
        } else {
          const p = w.others.get(id);
          if (p) { p.x = x / WCOLS; p.tx = p.x; p.y = y / WROWS; p.ty = p.y; }
        }
      };
      w.slams = w.slams.filter((q) => {
        const here = (id) => id === w.id || w.others.has(id);
        if (!here(q.a) || !here(q.v)) return false;
        const tt = (t - q.start) / 1000;
        if (q.kind === 'slam') {
          if (!q.hit && tt >= 1.1) {
            q.hit = true;
            w.fx.push({ x: q.fx, y: q.fy, at: t, kind: 'slam' });
            w.shakeUntil = t + 350; w.shakeAmp = 7;
            playSlam(w.audio);
          }
        } else {
          while (q.hits < JAB_N && tt >= jabAt(q.hits)) {
            const pv = fightPose(q, q.v, tt);
            const finisher = q.hits === JAB_N - 1;
            w.fx.push({ x: pv.mx, y: pv.my, at: t, kind: finisher ? 'ko' : 'hit' });
            w.shakeUntil = t + (finisher ? 350 : 160); w.shakeAmp = finisher ? 7 : 3;
            if (finisher) playSlam(w.audio); else playPunch(w.audio);
            q.hits += 1;
          }
        }
        if (tt < q.dur / 1000) return true;
        settle(q.a, q.px, q.py);
        settle(q.v, q.fx, q.fy);
        return false;
      });
      w.fx = w.fx.filter((f) => t - f.at < 1000);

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
      // a slam shakes the whole view for a moment
      const shake = t < w.shakeUntil ? ((w.shakeUntil - t) / 350) * (w.shakeAmp || 0) : 0;
      const view = { x: cam.x + ((Math.random() - 0.5) * shake * 2) / T, y: cam.y + ((Math.random() - 0.5) * shake * 2) / T };
      const sx = (x) => rx + (x - view.x) * T; // map tiles -> screen pixels
      const sy = (y) => ry + (y - view.y) * T;

      // Everybody in the room (positions in map tiles, plus the screen spot used for chat bubbles)
      const jumpZ = (at) => { const u = (t - at) / JUMP_MS; return u >= 0 && u < 1 ? 4 * u * (1 - u) * JUMP_H : 0; };
      const mkPerson = (id, mx0, my0, jumpAt, extra) => {
        const q = w.slams.find((o) => o.a === id || o.v === id);
        const ps = q ? fightPose(q, id, (t - q.start) / 1000) : null;
        const base = ps || { mx: mx0, my: my0, z: jumpZ(jumpAt), rot: 0, armsUp: 0, stars: false };
        return { ...extra, ...base, id, seed: seedOf(id), x: sx(base.mx), y: sy(base.my) };
      };
      const people = Array.from(w.others.entries()).map(([id, p]) => mkPerson(id, p.x * WCOLS, p.y * WROWS, p.jumpAt || -1e9, {
        moving: Math.abs(p.tx - p.x) * WCOLS > 0.03 || Math.abs(p.ty - p.y) * WROWS > 0.03,
        run: !!p.run, name: p.name, avatar: p.avatar, head: imageFor(p.avatar), self: false,
      }));
      if (me && myName) {
        people.push(mkPerson(w.id, me.x, me.y, w.jumpAt, {
          moving: !!w.meMoving, run: !!w.meMoving && w.keys.has('run'), name: myName, avatar: myAvatar, head: imageFor(myAvatar), self: true,
        }));
      }

      // The dungeon itself (floor, walls, torches, furniture, heroes, lighting) is painted by gameArt.js, clipped to the box
      ctx.save();
      ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();
      renderWorld(ctx, art, {
        rx, ry, rw, rh, cam: view, vcols: VCOLS, vrows: VROWS, t, light, people,
        fx: w.fx.map((f) => ({ x: f.x, y: f.y, age: (t - f.at) / 1000, kind: f.kind })),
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
        const by = Math.max(ry + 2, p.y - 60 * k - 12 - bh);
        ctx.globalAlpha = Math.min(1, left / 500);
        ctx.fillStyle = '#f4e9cc'; // parchment bubble
        ctx.strokeStyle = '#170f22';
        ctx.lineWidth = 2;
        roundRect(ctx, bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2b1a22';
        ctx.textAlign = 'left';
        lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 5 + (i + 1) * lh - 4));
        ctx.textAlign = 'center';
        ctx.globalAlpha = 1;
      });

      // "E" prompt above the visitor you can attack (only shows when you're close to them)
      if (w.target) {
        const p = people.find((o) => o.id === w.target);
        if (p && p.x > rx && p.x < rx + rw && p.y > ry && p.y < ry + rh) {
          const label = '[E] ATTACK';
          ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
          const pw = ctx.measureText(label).width + 16;
          const px = clamp(p.x - pw / 2, rx + 2, rx + rw - pw - 2);
          const py = Math.max(ry + 2, p.y - 82 * k + Math.sin(t * 0.006) * 2);
          ctx.fillStyle = '#170f22';
          ctx.strokeStyle = '#ffd76a';
          ctx.lineWidth = 1.5;
          roundRect(ctx, px, py, pw, 19, 6); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ffd76a';
          ctx.textAlign = 'center';
          ctx.fillText(label, px + pw / 2, py + 13);
        }
      }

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
    const key = e.key.toLowerCase();
    if (key === ' ' || key === 'spacebar') { // jump
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantJump = true;
      return;
    }
    if (key === 'e') { // slam
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantSlam = true;
      return;
    }
    const dir = KEYS[key];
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

  // Touch devices get on-screen buttons (the keyboard controls stay as they are).
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const hold = (dir) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      const w = world.current;
      if (!w.audio) w.audio = makeAudio();
      if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
      setFocused(true);
      w.keys.add(dir);
    },
    onPointerUp: () => world.current.keys.delete(dir),
    onPointerCancel: () => world.current.keys.delete(dir),
    onPointerLeave: () => world.current.keys.delete(dir),
  });
  const tap = (flag) => (e) => {
    e.preventDefault();
    setFocused(true);
    if (identity.current.name) world.current[flag] = true;
  };

  if (!chatClient || !wide) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`game-canvas${focused ? '' : ' is-blurred'}`}
        tabIndex={0}
        aria-label="Roaming room: click, then use WASD or the arrow keys, Shift to run, Space to jump, E to attack someone nearby"
        onMouseDown={handleDown}
        onMouseMove={handleMove}
        onKeyDown={(e) => setKey(e, true)}
        onKeyUp={(e) => setKey(e, false)}
        onFocus={() => setFocused(true)}
        onBlur={() => { world.current.keys.clear(); setFocused(false); }}
      />
      <div className="game-head" style={{ top: layout.top - 34, right: layout.right }}>
        <span>{online} online</span>
        <span>wasd move · shift run · space jump · e attack</span>
      </div>
      {coarse && (
        <div className="game-touch" style={{ top: layout.top + layout.h + 8, right: layout.right, width: layout.w }} onMouseDown={(e) => e.preventDefault()}>
          <div className="game-pad">
            <button type="button" className="gp-up" aria-label="up" {...hold('up')}>▲</button>
            <button type="button" className="gp-left" aria-label="left" {...hold('left')}>◀</button>
            <button type="button" className="gp-down" aria-label="down" {...hold('down')}>▼</button>
            <button type="button" className="gp-right" aria-label="right" {...hold('right')}>▶</button>
          </div>
          <div className="game-acts">
            <button type="button" onPointerDown={tap('wantJump')}>jump</button>
            <button type="button" onPointerDown={tap('wantSlam')}>attack</button>
          </div>
        </div>
      )}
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