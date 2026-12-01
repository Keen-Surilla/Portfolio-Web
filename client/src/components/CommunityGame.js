import React, { useEffect, useRef, useState } from 'react';
import './CommunityGame.css';
import './CommunityGameTouch.css';
import { chatClient } from '../utils/communitySupabase';
import { avatarSvg, AVATAR_COUNT } from './avatars';
import { makeArt, renderWorld, drawBanner, drawRunLines } from '../utils/gameArt';

// True while a media query matches (and updates when it changes)
export const useMedia = (query) => {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setOn(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return on;
};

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
const CHOKE_CD = 15000; // the ultimate (Q): wait between chokes
const CHOKE_DUR = 4100; // how long a choke lasts, in ms
// ---- Ultimate no. 2: GLUTTON’S ABSOLUTION (kind 'feast' in the code). Q picks it or the choke at random. Times are seconds into the move. ----
// Windup (the dash) -> hit check (you must be in reach) -> cutscene lock (both locked) -> phases 1 to 5 -> clean-up and cooldown.
const FEAST = {
  chance: 0.5,         // chance that Q picks Glutton’s Absolution instead of the choke
  dur: 6800,           // total length in ms (after the poster pause)
  suck: [0.3, 0.8],    // phase 1, capture: the victim is pulled into the mouth between these times
  chewTo: 1.5,         // phase 1 ends: the lump has slid down into the belly
  bloodTo: 2.5,        // phase 2 ends: digesting in the belly (the skeleton shows through)
  spitAt: 3.0,         // phase 3: the lump comes back up, the caster burps, then spits out the acid-coated skeleton
  landAt: 3.45,        // when the bones hit the ground
  soulFrom: 3.8,       // phase 4: the soul rises
  reviveFrom: 5.0,     // phase 5: golden light, the bones dissolve, the victim is restored
  invuln: 1500,        // ms nobody can attack the revived player
};
const isUlt = (q) => q.kind === 'choke' || q.kind === 'feast';
const FREEZE_MS = 1750; // the two people in a choke hold still this long while the CHOKE poster is on screen (the rest of the room keeps going)
const SEND_MS = 200; // position updates per player: 5 per second
const R = 0.3;       // player radius in tiles
const BUBBLE_MS = 7000;
const MAX_TEXT = 80;

// Roaming monsters (they live on your own screen: other visitors do not see them)
const MON_N = 5;          // how many are alive at once
const MON_HP = 3;         // hits to kill one
const MON_SPEED = 1.1;    // tiles per second
const MON_RESPAWN = 5000; // ms until a dead one comes back somewhere else
const PUNCH_CD = 380;     // wait between your hits on a monster (E)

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

// The choke: a low, rasping noise while the victim is held, ending in a wet thump.
const playChoke = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  src.loop = true;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(180, t + 1.8);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.3, t + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 1.95);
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

// Sprays blood droplets from a spot (x, y in tiles, z = height in tiles). They fall, then leave a stain on the floor.
const playGulp = (a) => { // a wet swallow
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(260, t);
  osc.frequency.exponentialRampToValueAtTime(60, t + 0.28);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.32, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.34);
};

const playBurp = (a) => { // a big, rumbling burp
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(95, t);
  osc.frequency.linearRampToValueAtTime(70, t + 0.15);
  osc.frequency.linearRampToValueAtTime(110, t + 0.3);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.65);
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.35, t + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  osc.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.72);
};

const playSizzle = (a) => { // acid hissing on bone
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf; src.loop = true;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'highpass'; filter.frequency.value = 3800;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.16, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 1.45);
};

const playChime = (a) => { // soft chime for the soul
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  [880, 1320].forEach((f, i) => {
    const osc = a.ctx.createOscillator();
    osc.type = 'sine'; osc.frequency.value = f;
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + i * 0.12);
    gain.gain.exponentialRampToValueAtTime(0.1, t + i * 0.12 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 1.3);
    osc.connect(gain); gain.connect(a.ctx.destination);
    osc.start(t + i * 0.12); osc.stop(t + i * 0.12 + 1.35);
  });
};

const playHoly = (a) => { // a rising choir chord for the revival
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  [392, 494, 587, 784].forEach((f, i) => {
    const osc = a.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f * 0.97, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.6);
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.5 + i * 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    osc.connect(gain); gain.connect(a.ctx.destination);
    osc.start(t); osc.stop(t + 2);
  });
};

const spurt = (w, x, y, z, n, power) => {
  for (let i = 0; i < n && w.blood.length < 220; i += 1) {
    const ang = Math.random() * Math.PI * 2;
    const sp = (0.4 + Math.random()) * power;
    w.blood.push({
      x, y, z,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.6,
      vz: 1.5 + Math.random() * power * 1.5,
      r: 0.04 + Math.random() * 0.05,
    });
  }
};

// ---- roaming monsters ----
const MON_SAVE = 'community-game-monsters';

// Remember the kill count and which monsters are wounded or dead (kept in this browser)
const saveMons = (w) => {
  try {
    const now = performance.now();
    localStorage.setItem(MON_SAVE, JSON.stringify({
      at: Date.now(),
      kills: w.kills,
      mons: w.mons.map((m) => ({
        hp: m.hp,
        respawnIn: m.dieAt === null ? null : Math.max(0, MON_RESPAWN - (now - m.dieAt)),
      })),
    }));
  } catch (e) { /* private mode or storage full: just skip saving */ }
};

// Put the saved state back onto freshly made monsters
const loadMons = (w) => {
  try {
    const saved = JSON.parse(localStorage.getItem(MON_SAVE) || 'null');
    if (!saved) return;
    const gone = Date.now() - (saved.at || 0); // time spent away counts towards respawning
    w.kills = Number(saved.kills) || 0;
    (saved.mons || []).forEach((sm, i) => {
      const m = w.mons[i];
      if (!m) return;
      if (sm.respawnIn !== null && sm.respawnIn !== undefined) {
        const left = sm.respawnIn - gone;
        if (left > 0) { m.hp = 0; m.dieAt = performance.now() - (MON_RESPAWN - left); }
      } else if (sm.hp > 0 && sm.hp <= MON_HP) {
        m.hp = sm.hp;
      }
    });
  } catch (e) { /* ignore a broken save */ }
};

const freshMonster = (avoid, id) => {
  let x = WCOLS / 2;
  let y = WROWS / 2;
  for (let i = 0; i < 80; i += 1) {
    const cx = WCOLS * (0.06 + Math.random() * 0.88);
    const cy = WALL + 1 + Math.random() * (WROWS - WALL - 2);
    if (blocked(cx, cy)) continue;
    if (avoid && Math.hypot(cx - avoid.x, cy - avoid.y) < 6) continue; // never pop up on top of me
    x = cx; y = cy; break;
  }
  return {
    id, x, y, tx: x, ty: y, kx: 0, ky: 0, wait: Math.random() * 1500,
    type: Math.floor(Math.random() * 3), seed: Math.random() * 6.28,
    hp: MON_HP, maxHp: MON_HP, face: Math.random() < 0.5 ? -1 : 1,
    hitAt: -1e9, dieAt: null, moving: false,
  };
};

const stepMonsters = (w, dt, t) => {
  w.mons.forEach((m) => {
    if (m.dieAt !== null) { // dead: wait, then come back somewhere else
      if (t - m.dieAt > MON_RESPAWN) Object.assign(m, freshMonster(w.me, m.id));
      return;
    }
    if (Math.abs(m.kx) > 0.05 || Math.abs(m.ky) > 0.05) { // knocked back by a hit
      const nx = m.x + m.kx * dt;
      const ny = m.y + m.ky * dt;
      if (!blocked(nx, m.y)) m.x = nx;
      if (!blocked(m.x, ny)) m.y = ny;
      const decay = Math.max(0, 1 - dt * 7);
      m.kx *= decay; m.ky *= decay;
      m.moving = false;
      return;
    }
    if (m.wait > 0) { m.wait -= dt * 1000; m.moving = false; return; }
    const dx = m.tx - m.x;
    const dy = m.ty - m.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.12) { // arrived: rest a moment, then pick a new spot nearby
      m.wait = 600 + Math.random() * 1800;
      m.moving = false;
      for (let i = 0; i < 10; i += 1) {
        const cx = clamp(m.x + (Math.random() - 0.5) * 8, 1, WCOLS - 1);
        const cy = clamp(m.y + (Math.random() - 0.5) * 8, WALL + 0.8, WROWS - 1);
        if (!blocked(cx, cy)) { m.tx = cx; m.ty = cy; break; }
      }
      return;
    }
    const sp = MON_SPEED * (m.type === 2 ? 1.4 : 1);
    const nx = m.x + (dx / len) * sp * dt;
    const ny = m.y + (dy / len) * sp * dt;
    let moved = false;
    if (!blocked(nx, m.y)) { m.x = nx; moved = true; }
    if (!blocked(m.x, ny)) { m.y = ny; moved = true; }
    if (!moved) { m.tx = m.x; m.ty = m.y; m.wait = 300; } // stuck on furniture: choose again
    if (Math.abs(dx) > 0.05) m.face = dx > 0 ? 1 : -1;
    m.moving = moved;
  });
};

const hitMonster = (w, m, t) => {
  m.hp -= 1;
  m.hitAt = t;
  const dx = m.x - w.me.x;
  const dy = m.y - w.me.y;
  const l = Math.hypot(dx, dy) || 1;
  m.kx = (dx / l) * 6; m.ky = (dy / l) * 6;
  m.face = dx > 0 ? -1 : 1; // turns to look at me
  w.face = dx > 0 ? 1 : -1;
  w.lastPunch = t; w.punchAt = t; w.punchSide *= -1;
  if (m.hp <= 0) {
    m.dieAt = t;
    w.kills += 1;
    w.fx.push({ x: m.x, y: m.y, at: t, kind: 'ko' });
    spurt(w, m.x, m.y, 0.4, 14, 1.8);
    w.shakeUntil = t + 300; w.shakeAmp = 6;
    playSlam(w.audio);
  } else {
    w.fx.push({ x: m.x, y: m.y, at: t, kind: 'hit' });
    spurt(w, m.x, m.y, 0.4, 5, 1.1);
    w.shakeUntil = t + 150; w.shakeAmp = 2.5;
    playPunch(w.audio);
  }
  saveMons(w);
};

const JAB_N = 6;                       // a flurry of six jabs
const jabAt = (k) => 0.372 + 0.18 * k; // when jab number k lands (the last one is the knock-out punch)

// Starts a fight move. `kind` is 'slam' or 'jab' (picked at random by the attacker), or 'choke' (the ultimate, key Q).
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
  const thrown = kind === 'slam' || kind === 'choke' || kind === 'feast'; // these end with the victim thrown or spat down in front of the attacker
  let fx = thrown ? px + dx * 1.1 : vx + dx * 1.2;
  let fy = thrown ? py + dy * 1.1 : vy + dy * 1.2;
  if (blocked(fx, fy)) { fx = vx; fy = vy; }
  w.slams.push({
    kind, a, v, start: now, dur: kind === 'slam' ? 2600 : kind === 'choke' ? CHOKE_DUR : kind === 'feast' ? FEAST.dur : 3000,
    ax, ay, vx, vy, px, py, fx, fy, dx, dy, sgn: dx >= 0 ? 1 : -1, hit: false, hits: 0, spurts: 0, banner: false, holdUntil: 0, chews: 0, ev: {},
  });
};

const POSE = { z: 0, rot: 0, armsUp: 0, stars: false, moving: false, run: false };

// Glutton’s Absolution: how far the caster's body is stretched toward the victim (0 = normal, 1 = fully stretched like a snake).
const feastSnake = (tt, F) => {
  if (tt < 0.15) return 0;
  if (tt < 0.5) return ease((tt - 0.15) / 0.35);                          // the body stretches out toward the victim
  if (tt < 0.8) return 1;                                                  // held there while the victim is swallowed whole
  if (tt < 1.1) return 1 - 0.65 * ease((tt - 0.8) / 0.3);                  // pulls back as the lump slides down
  if (tt < 1.5) return 0.35 - 0.2 * ease((tt - 1.1) / 0.4);
  if (tt < F.bloodTo) return 0.15;                                         // digesting
  if (tt < F.spitAt) return 0.15 + 0.35 * ease((tt - F.bloodTo - 0.2) / 0.3); // leans forward to burp and spit
  if (tt < 3.3) return 0.5;
  return 0.5 * (1 - ease((tt - 3.3) / 0.6));
};
// Where the stretched caster's mouth is, in tiles to the side (x) and as the height (z) that puts somebody's middle in it.
const snakeMouth = (sn) => {
  const S = 1 + 0.5 * sn; const th = 0.55 * sn; // the same stretch and lean that gameArt.js draws
  return { x: 0.725 * S * Math.sin(th), z: 0.725 * S * Math.cos(th) - 0.525 };
};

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
    if (s.kind === 'feast') { // the body stretches like a snake, swallows the victim whole, digests, burps and spits out the skeleton
      const F = FEAST;
      const sn = feastSnake(tt, F);
      let sq = 0;
      if (tt >= 0.85 && tt < F.chewTo) sq = 0.06 * Math.sin(tt * 26);           // a wobble with every gulp as the lump goes down
      else if (tt >= F.chewTo && tt < F.bloodTo) sq = 0.05 * Math.sin(tt * 34);  // the belly jiggles while it digests
      else if (tt >= F.bloodTo && tt < F.spitAt) sq = -0.12 * Math.sin(Math.PI * ((tt - F.bloodTo) / (F.spitAt - F.bloodTo))); // heaving up a burp
      // The swallowed lump: slides from the neck down to the belly, sits there (the skeleton shows through), then rises again for the burp.
      const down = ease((tt - 0.85) / 0.6);
      const rise = ease((tt - F.bloodTo) / 0.5);
      const bulge = down * (1 - rise);
      let belly = 0;
      if (tt >= 0.85 && tt < F.spitAt + 0.1) belly = (0.6 + 0.4 * down) * (1 - 0.4 * rise) * (1 - ease((tt - F.spitAt) / 0.1));
      const digest = ease((tt - F.chewTo) / 0.4) * (1 - ease((tt - F.bloodTo - 0.05) / 0.35)); // green glow and the skeleton inside the belly
      // The big open mouth (0 = closed, 1 = wide open, up to 1.45 = jaws unhinged like a snake's)
      let maw = 0;
      if (tt >= 0.15 && tt < F.suck[1]) maw = 1.45 * ease((tt - 0.15) / 0.25);
      else if (tt >= F.suck[1] && tt < F.suck[1] + 0.15) maw = 1.45 - 1.25 * ease((tt - F.suck[1]) / 0.15); // SNAP shut
      else if (tt >= F.suck[1] + 0.15 && tt < 1.5) maw = 0.2 + 0.12 * Math.abs(Math.sin(tt * 9));          // gulping
      else if (tt >= F.bloodTo && tt < F.spitAt) maw = 0.9 * ease((tt - F.bloodTo) / (F.spitAt - F.bloodTo)); // the burp comes up
      else if (tt >= F.spitAt && tt < F.landAt + 0.15) maw = 1.3;                                             // the skeleton comes out
      else if (tt >= F.landAt + 0.15 && tt < F.landAt + 0.55) maw = 1.3 * (1 - ease((tt - F.landAt - 0.15) / 0.4));
      const spit = tt >= F.spitAt && tt < F.spitAt + 0.8 ? (tt - F.spitAt) / 0.8 : 0; // 0 to 1 while bone shards and acid fly out
      const burp = tt >= 2.8 && tt < 3.25 ? (tt - 2.8) / 0.45 : 0;                   // 0 to 1 while the burp cloud rolls out
      return { ...base, armsUp: 0.6 * sn, sq, snake: sn, bulge, belly, digest, maw, spit, burp };
    }
    if (s.kind === 'choke') { // both arms stay up, holding the victim by the throat until they are thrown down
      const up = tt < 2.5 ? ease((tt - 0.3) / 0.3) : tt < 2.65 ? 1 - ease((tt - 2.5) / 0.15) : 0;
      return { ...base, armsUp: up * 0.9 };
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

  if (s.kind === 'feast') {
    const F = FEAST;
    const mx = s.px + s.dx * 0.35; // the caster's mouth
    const my = s.py + s.dy * 0.35;
    if (tt < F.suck[0]) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < F.suck[1]) { // phase 1: pulled head first into the stretched, wide-open mouth and swallowed whole
      const u = ease((tt - F.suck[0]) / (F.suck[1] - F.suck[0]));
      const m = snakeMouth(feastSnake(tt, F));
      // Shrinks around their middle and is drawn in front of the caster's throat but behind the teeth (eaten = who is eating them).
      return { ...POSE, mx: lerp(s.vx, s.px + s.sgn * m.x, u), my: lerp(s.vy, s.py, u), z: m.z * u, armsUp: 0.7, rot: -q * 0.8 * u, scale: 1 - 0.65 * u, cp: 1, eaten: s.a };
    }
    if (tt < F.spitAt) return { ...POSE, mx, my, hide: 1 }; // phases 1 and 2: inside the caster, not drawn
    if (tt < F.landAt) { // phase 3: spat out as acid-coated bones
      const u = (tt - F.spitAt) / (F.landAt - F.spitAt);
      const m0 = snakeMouth(feastSnake(F.spitAt, F));
      return { ...POSE, mx: lerp(s.px + s.sgn * m0.x, s.fx, ease(u)), my: lerp(s.py, s.fy, ease(u)), z: m0.z * (1 - u) + 0.55 * Math.sin(Math.PI * u), rot: q * ease(u), bones: 1, acid: ease(u), scale: 0.45 + 0.55 * ease(u), cp: 1 }; // out of the mouth and over to the floor
    }
    if (tt < F.reviveFrom) { // phase 4: the bones lie there steaming while the soul rises
      return { ...POSE, mx: s.fx, my: s.fy, rot: q, bones: 1, acid: 1, soul: tt >= F.soulFrom ? Math.max(0.001, (tt - F.soulFrom) / (F.reviveFrom - F.soulFrom)) : 0 };
    }
    // phase 5: golden light, the bones dissolve, they are lifted, stand up and are lowered gently
    const dis = ease((tt - F.reviveFrom - 0.2) / 0.8);
    const lifted = ease((tt - 5.4) / 0.5) * (1 - ease((tt - 6.2) / 0.55));
    const stand = ease((tt - 5.4) / 0.6);
    const beam = ease((tt - F.reviveFrom) / 0.3) * (1 - ease((tt - 6.4) / 0.4));
    return { ...POSE, mx: s.fx, my: s.fy, z: 0.65 * lifted, rot: q * (1 - stand), bones: 1 - dis, acid: 1 - dis, pillar: Math.max(0.001, beam) };
  }

  if (s.kind === 'choke') {
    const H = 1.0;
    const hx = s.px + s.dx * 0.55; // where they are held: right in front of the attacker's hands
    const hy = s.py + s.dy * 0.55;
    if (tt < 0.3) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < 0.75) { // grabbed by the throat and lifted
      const u = ease((tt - 0.3) / 0.45);
      return { ...POSE, mx: lerp(s.vx, hx, u), my: lerp(s.vy, hy, u), z: H * u, armsUp: 0.5 * u };
    }
    if (tt < 2.5) { // held in the air, kicking and shaking
      const sh = Math.sin(tt * 30);
      return { ...POSE, mx: hx + s.dy * sh * 0.02, my: hy - s.dx * sh * 0.02, z: H + Math.sin(tt * 18) * 0.04, rot: sh * 0.12, armsUp: 0.45 + 0.35 * Math.abs(Math.sin(tt * 22)) };
    }
    if (tt < 2.65) { // thrown down
      const u = (tt - 2.5) / 0.15;
      const u2 = u * u;
      return { ...POSE, mx: lerp(hx, s.fx, u2), my: lerp(hy, s.fy, u2), z: H * (1 - u2), rot: q * u2, armsUp: 0.5 * (1 - u) };
    }
    if (tt < 3.7) { // lying there, dizzy
      return { ...POSE, mx: s.fx, my: s.fy, rot: q, stars: tt > 2.85 };
    }
    const u = ease((tt - 3.7) / 0.4); // getting back up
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
  if (d.compact) { // phone layout: the room is centred under the tab bar, the controls go along the bottom
    const top = 56;
    const portrait = d.h >= d.w;
    const side = d.coarse && !portrait ? 160 : 8;   // landscape: keep the sides free for the controls
    const dock = d.coarse && portrait ? 170 : 0;    // portrait: the controls sit under the room
    d.tile = Math.floor(clamp(Math.min((d.w - side * 2) / VCOLS, (d.h - top - dock - 8) / VROWS), 16, 46));
    d.ox = Math.round((d.w - VCOLS * d.tile) / 2);
    d.oy = Math.round(top + Math.max(6, (d.h - top - dock - VROWS * d.tile) / 2));
    return;
  }
  const share = d.coarse ? 0.44 : 0.30;             // tablets get a bigger room
  const spare = d.coarse ? 270 : 220;               // and leave space under it for the controls
  d.tile = Math.floor(clamp(Math.min((d.w * share) / VCOLS, (d.h - spare) / VROWS), 24, 46));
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

// On-screen joystick: drag to walk in 8 directions, push right out to the edge of the ring to run.
const Joystick = ({ onMove, onEnd }) => {
  const ref = useRef(null);
  const pid = useRef(null);
  const [k, setK] = useState({ x: 0, y: 0, run: false, on: false });
  const read = (e) => {
    const r = ref.current.getBoundingClientRect();
    const R = r.width / 2;
    const dx = e.clientX - (r.left + R);
    const dy = e.clientY - (r.top + R);
    const len = Math.hypot(dx, dy);
    const reach = R * 0.62; // how far the knob itself travels
    const c = len > reach ? reach / len : 1;
    const ux = len ? dx / len : 0;
    const uy = len ? dy / len : 0;
    const live = len > R * 0.22; // small dead zone in the middle
    const run = live && len > R * 0.95;
    setK({ x: dx * c, y: dy * c, run, on: true });
    onMove({ l: live && ux < -0.38, r: live && ux > 0.38, u: live && uy < -0.38, d: live && uy > 0.38, run });
  };
  const end = () => {
    if (pid.current === null) return;
    pid.current = null;
    setK({ x: 0, y: 0, run: false, on: false });
    onEnd();
  };
  return (
    <div
      ref={ref}
      className={`gm-stick${k.on ? ' on' : ''}${k.run ? ' run' : ''}`}
      role="group"
      aria-label="Move: drag the stick, push to the edge to run"
      onPointerDown={(e) => { e.preventDefault(); pid.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); read(e); }}
      onPointerMove={(e) => { if (pid.current === e.pointerId) read(e); }}
      onPointerUp={(e) => { if (pid.current === e.pointerId) end(); }}
      onPointerCancel={(e) => { if (pid.current === e.pointerId) end(); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="gm-stick-arrows" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M50 12 L58 24 H42 Z M50 88 L58 76 H42 Z M12 50 L24 42 V58 Z M88 50 L76 42 V58 Z" />
      </svg>
      <span className="gm-knob" style={{ transform: `translate(${k.x}px, ${k.y}px)` }} />
      {k.run && <span className="gm-runtag">run</span>}
    </div>
  );
};

const ActBtn = ({ cls, label, aria, onPress }) => {
  const [down, setDown] = useState(false);
  const up = () => setDown(false);
  return (
    <button
      type="button"
      className={`gm-btn ${cls}${down ? ' down' : ''}`}
      aria-label={aria}
      onPointerDown={(e) => { setDown(true); onPress(e); }}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
};

const CommunityGame = ({ active, name, avatar, onClose, compact = false, hidden = false, onOnline }) => {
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
      lastChoke: -1e9,   // when I last used the ultimate
      ultBy: new Map(),  // who choked last (stops spam from other visitors)
      blood: [],         // blood droplets in the air
      stains: [],        // blood on the floor
      banner: null,      // the big "CHOKE!" banner: { at, sub }
      shakeUntil: 0,
      shakeAmp: 0,
      target: null,      // the visitor close enough to slam, if any
      wantJump: false,
      wantSlam: false,
      wantChoke: false,
      dir: { x: 1, y: 0 }, // the way I last moved (speed lines and the lean follow it)
      runAmt: 0,           // 0 to 1: how strongly the sprint effects show
      mons: [],            // the roaming monsters
      monTarget: null,     // the monster close enough to hit, if any
      kills: 0,
      safe: new Map(),     // id -> time until they can be attacked again (just revived)
      lastPunch: -1e9,
      punchAt: -1e9,
      punchSide: 1,
      face: 1,
    };
  }
  const [focused, setFocused] = useState(false);
  const [online, setOnline] = useState(0);
  const [layout, setLayout] = useState({ cx: 0, cy: 0, top: 0, right: 0, w: 0, h: 0 });
  const coarse = useMedia('(pointer: coarse)');                   // a touch screen: show the joystick
  const hasCursor = useMedia('(hover: hover) and (pointer: fine)'); // a mouse: clicking outside the room exits
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  useEffect(() => { if (onOnline) onOnline(online); }, [online, onOnline]);

  // Touch screens: while the game is showing, a long press must never select text or pop up Copy / Select All.
  useEffect(() => {
    if (!active || hidden || !coarse) return undefined;
    const body = document.body;
    const prev = body.style.userSelect;
    const prevWebkit = body.style.webkitUserSelect;
    body.style.userSelect = 'none';
    body.style.webkitUserSelect = 'none';
    const clear = () => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return; // typing is fine
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    };
    const stop = (e) => {
      const el = e.target;
      if (el && el.closest && el.closest('.gm-ui, .game-canvas')) e.preventDefault();
    };
    document.addEventListener('selectionchange', clear);
    document.addEventListener('touchstart', stop, { passive: false });
    document.addEventListener('contextmenu', stop);
    return () => {
      document.removeEventListener('selectionchange', clear);
      document.removeEventListener('touchstart', stop);
      document.removeEventListener('contextmenu', stop);
      body.style.userSelect = prev;
      body.style.webkitUserSelect = prevWebkit;
    };
  }, [active, hidden, coarse]);

  // Place me in the room before anything connects.
  useEffect(() => {
    if (!active) return;
    const w = world.current;
    if (!w.me) w.me = spawn();
    if (!w.safe) w.safe = new Map();
    if (!w.mons || !w.mons.length) {
      w.mons = Array.from({ length: MON_N }, (_, i) => freshMonster(w.me, i));
      loadMons(w);
    }
  }, [active]);

  // Live connection: who is here (presence), where they are and what they say (broadcast). Nothing is saved.
  useEffect(() => {
    if (!chatClient || !active) return undefined;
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
      const kind = payload.k === 'jab' ? 'jab' : payload.k === 'choke' ? 'choke' : payload.k === 'feast' ? 'feast' : 'slam';
      if (w.safe && (w.safe.get(v) || 0) > performance.now()) return; // just revived: untouchable for a moment
      if (now - (w.slamBy.get(a) || -1e9) < 1500) return;
      if (kind === 'choke' || kind === 'feast') {
        if (now - (w.ultBy.get(a) || -1e9) < CHOKE_CD * 0.6) return; // an ultimate can't be spammed
        w.ultBy.set(a, now);
      }
      w.slamBy.set(a, now);
      const ax = clamp(num(payload.ax, 0), 0, WCOLS);
      const ay = clamp(num(payload.ay, 0), 0, WROWS);
      // if I'm the one being hit, my own position is the truth
      const vx = v === w.id && w.me ? w.me.x : clamp(num(payload.vx, ax), 0, WCOLS);
      const vy = v === w.id && w.me ? w.me.y : clamp(num(payload.vy, ay), 0, WROWS);
      beginFight(w, kind, a, v, ax, ay, vx, vy, now);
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
  }, [active]);

  // Join (or update) once a name is chosen.
  useEffect(() => {
    const w = world.current;
    if (w.track) w.track();
  }, [name, avatar, active]);

  // The chat announces each message it sends; it shows above my head and goes out to everyone else.
  useEffect(() => {
    if (!active) return undefined;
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
  }, [active]);

  // Draw and move, every frame.
  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = world.current;
    const d = w.dim;
    d.compact = compact;
    d.coarse = coarse;
    const images = new Map();
    let art = null;                              // the cached artwork, rebuilt when the tile size changes
    const light = document.createElement('canvas'); // scratch canvas for the lighting
    let last = performance.now();
    let raf = 0;

    const resize = () => {
      measure(d);
      canvas.width = Math.round(d.w * dpr);
      canvas.height = Math.round(d.h * dpr);
      canvas.style.width = `${d.w}px`;
      canvas.style.height = `${d.h}px`;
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
      if (hiddenRef.current) { // the chat tab is showing: nothing to draw, nothing held down
        last = t;
        if (w.keys.size) w.keys.clear();
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.05, (t - last) / 1000);
      const adv = t - last; // real ms since the last frame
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
        const locked = w.slams.some((q) => q.a === w.id || q.v === w.id); // can't walk during a slam or the pause
        if (locked) { dx = 0; dy = 0; }
        if (dx && dy) { dx *= 0.7071; dy *= 0.7071; }
        if (dx || dy) w.dir = { x: dx, y: dy };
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
        w.monTarget = null;
        const slamReady = t - w.lastSlam > SLAM_CD;
        const chokeReady = t - w.lastChoke > CHOKE_CD;
        let best = NEAR;
        if (!locked && (slamReady || chokeReady)) {
          w.others.forEach((p, id) => {
            if (w.slams.some((q) => q.a === id || q.v === id)) return;
            if (w.safe && (w.safe.get(id) || 0) > t) return; // just revived: untouchable for a moment
            const dd = Math.hypot(p.x * WCOLS - me.x, p.y * WROWS - me.y);
            if (dd < best) { best = dd; w.target = id; }
          });
        }
        // The nearest living monster in reach. E hits it (quick hits, unlike the slow slam on visitors).
        let bestM = NEAR;
        if (!locked) {
          w.mons.forEach((m) => {
            if (m.dieAt !== null) return;
            const dd = Math.hypot(m.x - me.x, m.y - me.y);
            if (dd < bestM) { bestM = dd; w.monTarget = m; }
          });
        }
        if (w.wantSlam && w.monTarget && (!w.target || bestM < best) && t - w.lastPunch > PUNCH_CD) {
          hitMonster(w, w.monTarget, t);
          w.wantSlam = false;
        }
        const useChoke = w.wantChoke && chokeReady;
        if ((useChoke || (w.wantSlam && slamReady)) && w.target) {
          const p = w.others.get(w.target);
          const vx = p.x * WCOLS;
          const vy = p.y * WROWS;
          const kind = useChoke ? (Math.random() < FEAST.chance ? 'feast' : 'choke') : Math.random() < 0.5 ? 'slam' : 'jab'; // E is random, Q is a random ultimate
          beginFight(w, kind, w.id, w.target, me.x, me.y, vx, vy, t);
          w.lastSlam = t;
          if (useChoke) w.lastChoke = t;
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
        w.wantChoke = false;
      } else {
        w.target = null;
      }

      // Ease other players toward where they last said they were
      const follow = Math.min(1, dt * 10);
      w.others.forEach((p) => { p.x += (p.tx - p.x) * follow; p.y += (p.ty - p.y) * follow; });
      stepMonsters(w, dt, t);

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
        if (isUlt(q) && t < q.holdUntil) q.start += adv; // the two fighters stay frozen on the first pose
        const tt = (t - q.start) / 1000;
        if (q.kind === 'slam') {
          if (!q.hit && tt >= 1.1) {
            q.hit = true;
            w.fx.push({ x: q.fx, y: q.fy, at: t, kind: 'slam' });
            w.shakeUntil = t + 350; w.shakeAmp = 7;
            playSlam(w.audio);
          }
        } else if (q.kind === 'choke') {
          if (!q.banner && tt >= 0) { // the choke begins: freeze the room and slam the poster in
            q.banner = true;
            q.holdUntil = t + FREEZE_MS;
            const nameOf = (id) => (id === w.id ? identity.current.name : (w.others.get(id) || {}).name) || 'guest';
            w.banner = { at: t, title: 'CHOKE!', sub: `${nameOf(q.a)} chokes ${nameOf(q.v)}` };
            playChoke(w.audio);
          }
          while (q.spurts < 8 && tt >= 0.9 + 0.2 * q.spurts) { // blood spurts while they are held
            const pv = fightPose(q, q.v, tt);
            spurt(w, pv.mx, pv.my, pv.z + 0.7, 7, 1.6);
            w.shakeUntil = t + 160; w.shakeAmp = 2.5;
            q.spurts += 1;
          }
          if (!q.hit && tt >= 2.65) { // thrown down: the biggest splash
            q.hit = true;
            w.fx.push({ x: q.fx, y: q.fy, at: t, kind: 'slam' });
            spurt(w, q.fx, q.fy, 0.3, 26, 2.6);
            w.shakeUntil = t + 350; w.shakeAmp = 9;
            playSlam(w.audio);
          }
        } else if (q.kind === 'feast') {
          const F = FEAST;
          if (!q.banner && tt >= 0) { // freeze the two fighters and slam the poster in
            q.banner = true;
            q.holdUntil = t + FREEZE_MS;
            const nameOf = (id) => (id === w.id ? identity.current.name : (w.others.get(id) || {}).name) || 'guest';
            w.banner = { at: t, title: 'GLUTTON’S ABSOLUTION!', sub: `${nameOf(q.a)} devours ${nameOf(q.v)}` };
            playChoke(w.audio);
          }
          const ev = q.ev;
          if (!ev.grab && tt >= F.suck[0]) { ev.grab = true; w.shakeUntil = t + 200; w.shakeAmp = 4; playGulp(w.audio); }
          if (!ev.swallow && tt >= F.suck[1]) { ev.swallow = true; w.shakeUntil = t + 300; w.shakeAmp = 7; playGulp(w.audio); }
          while (q.chews < 4 && tt >= F.suck[1] + 0.15 + 0.17 * q.chews) { // chewing: a shake and a thud with each bite
            q.chews += 1;
            w.shakeUntil = t + 140; w.shakeAmp = 3;
            playBump(w.audio);
          }
          if (!ev.burp && tt >= 2.8) { ev.burp = true; w.shakeUntil = t + 250; w.shakeAmp = 5; playBurp(w.audio); } // the burp
          if (!ev.spit && tt >= F.spitAt) { // phase 3: the skeleton is spat out
            ev.spit = true;
            w.shakeUntil = t + 300; w.shakeAmp = 7;
            playSlam(w.audio);
          }
          if (!ev.land && tt >= F.landAt) {
            ev.land = true;
            w.fx.push({ x: q.fx, y: q.fy, at: t, kind: 'slam' });
            w.shakeUntil = t + 350; w.shakeAmp = 8;
            playSizzle(w.audio);
          }
          if (!ev.soul && tt >= F.soulFrom) { ev.soul = true; playChime(w.audio); } // phase 4
          if (!ev.revive && tt >= F.reviveFrom) { ev.revive = true; w.shakeUntil = t + 250; w.shakeAmp = 3; playHoly(w.audio); } // phase 5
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
        if (q.kind === 'feast') { // clean-up: all effects come from this move's own state, so nothing is left behind; the revived player is safe for a moment
          if (!w.safe) w.safe = new Map();
          w.safe.set(q.v, t + FEAST.invuln);
        }
        settle(q.a, q.px, q.py);
        settle(q.v, q.fx, q.fy);
        return false;
      });
      w.fx = w.fx.filter((f) => t - f.at < 1000);

      // Blood: droplets fall, then become stains on the floor that fade out
      w.blood = w.blood.filter((b) => {
        b.vz -= 9 * dt;
        b.z += b.vz * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.z > 0) return true;
        if (w.stains.length < 140) w.stains.push({ x: b.x, y: b.y, r: b.r * (0.7 + Math.random() * 0.9), at: t });
        return false;
      });
      w.stains = w.stains.filter((s) => t - s.at < 9000);

      // How strongly the sprint effects show (fades in and out smoothly)
      const sprinting = !!(me && myName) && !!w.meMoving && w.keys.has('run');
      w.runAmt += ((sprinting ? 1 : 0) - w.runAmt) * Math.min(1, dt * 8);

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
        const out = { ...extra, ...base, id, seed: seedOf(id), x: sx(base.mx), y: sy(base.my) };
        if (q) {
          const tq = (t - q.start) / 1000;
          if (ps && ps.run) out.dir = { x: q.dx, y: q.dy }; // the attacker dashes in
          if (q.kind === 'choke' && tq >= 0.3 && tq < 2.5) { // while held: both are lit up and the arms reach the throat
            if (id === q.a) out.grip = q.v;
            if (id === q.v) out.choked = true;
          }
        }
        return out;
      };
      const people = Array.from(w.others.entries()).map(([id, p]) => {
        const ddx = (p.tx - p.x) * WCOLS;
        const ddy = (p.ty - p.y) * WROWS;
        if (Math.hypot(ddx, ddy) > 0.03) p.dir = { x: ddx, y: ddy }; // the way they are running
        return mkPerson(id, p.x * WCOLS, p.y * WROWS, p.jumpAt || -1e9, {
          moving: Math.abs(p.tx - p.x) * WCOLS > 0.03 || Math.abs(p.ty - p.y) * WROWS > 0.03,
          run: !!p.run, dir: p.dir, name: p.name, avatar: p.avatar, head: imageFor(p.avatar), self: false,
        });
      });
      if (me && myName) {
        people.push(mkPerson(w.id, me.x, me.y, w.jumpAt, {
          moving: !!w.meMoving, run: !!w.meMoving && w.keys.has('run'), dir: w.dir, name: myName, avatar: myAvatar, head: imageFor(myAvatar), self: true,
          // fists up and a punch while I am hitting a monster
          stance: t - w.punchAt < 260, facing: w.face, jab: t - w.punchAt < 260 ? Math.sin((Math.PI * (t - w.punchAt)) / 260) : 0, jabSide: w.punchSide,
        }));
      }

      // The dungeon itself (floor, walls, torches, furniture, heroes, lighting) is painted by gameArt.js, clipped to the box
      ctx.save();
      ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();

      // A choke zooms the view in on the victim (the box itself stays the same size)
      const zq = w.slams.find(isUlt);
      const zp = zq && people.find((o) => o.id === zq.v);
      let focus = null;
      ctx.save();
      if (zp) {
        const tz = (t - zq.start) / 1000;
        if (zq.kind === 'feast') { // green while it eats and digests, gold for the revival
          const F = FEAST;
          const amt = ease(tz / 0.4) * (1 - ease((tz - 6.3) / 0.5));
          if (tz < F.reviveFrom) focus = { mx: zp.mx, my: zp.my, z: zp.z, amt, dark: '0,22,8', glow: '120,255,80' };
          else focus = { mx: zp.mx, my: zp.my, z: zp.z, amt, dark: '30,20,0', glow: '255,215,120' };
        } else {
          // everything but the two fighters goes dark and red while the choke lasts
          focus = { mx: zp.mx, my: zp.my, z: zp.z, amt: ease(tz / 0.4) * (1 - ease((tz - 2.7) / 0.5)) };
        }
        const zf = zq.kind === 'feast' ? 0.3 * ease((tz - 0.2) / 0.5) * (1 - ease((tz - 6.3) / 0.5)) : 0.3 * (tz < 2.6 ? ease((tz - 0.2) / 0.5) : 1 - ease((tz - 2.6) / 0.5));
        const zoom = 1 + zf;
        const zx = clamp(zp.x, rx, rx + rw);
        const zy = clamp(zp.y - 30 * k, ry, ry + rh);
        ctx.translate(zx, zy); ctx.scale(zoom, zoom); ctx.translate(-zx, -zy);
      }
      const monsters = w.mons.map((m) => ({
        mx: m.x, my: m.y, face: m.face, type: m.type, seed: m.seed, hp: m.hp, maxHp: m.maxHp,
        hurt: Math.max(0, 1 - (t - m.hitAt) / 220),
        dead: m.dieAt === null ? 0 : ease((t - m.dieAt) / 900),
        down: m.dieAt !== null, moving: m.moving,
      }));
      renderWorld(ctx, art, {
        rx, ry, rw, rh, cam: view, vcols: VCOLS, vrows: VROWS, t, light, people, monsters, focus,
        fx: w.fx.map((f) => ({ x: f.x, y: f.y, age: (t - f.at) / 1000, kind: f.kind })),
      });

      // White speed lines rushing past the room while I sprint
      const meP = people.find((o) => o.self);
      if (meP && w.runAmt > 0.02) {
        drawRunLines(ctx, { rx, ry, rw, rh, k, t, dir: w.dir, px: meP.x, py: meP.y, amt: w.runAmt });
      }

      // Blood on the floor, then droplets in the air
      w.stains.forEach((s) => {
        const a = Math.min(1, (9000 - (t - s.at)) / 2500) * 0.8;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#6e0b15';
        ctx.beginPath();
        ctx.ellipse(sx(s.x), sy(s.y), s.r * T * 1.7, s.r * T * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      w.blood.forEach((b) => {
        ctx.fillStyle = '#c4101f';
        ctx.beginPath();
        ctx.arc(sx(b.x), sy(b.y) - b.z * T * 1.1, Math.max(1.5, b.r * T), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // The power-up banner (Zombie Tsunami style): chrome lettering zooms in on a slanted band with speed lines
      const bn = w.banner;
      if (bn) {
        if (t - bn.at > 2100) w.banner = null;
        else drawBanner(ctx, { rx, ry, rw, rh, k, age: t - bn.at, title: bn.title || 'CHOKE!', tag: 'ULTIMATE', sub: bn.sub });
      }
      ctx.textBaseline = 'alphabetic';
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
          const label = t - w.lastChoke > CHOKE_CD ? '[E] ATTACK · [Q] CHOKE' : '[E] ATTACK';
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

      // Ultimate meter: shows when the choke is ready
      if (me && myName) {
        const wait = CHOKE_CD - (t - w.lastChoke);
        const label = wait <= 0 ? 'ULT [Q] READY' : `ULT ${Math.ceil(wait / 1000)}s`;
        ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
        const lw = ctx.measureText(label).width + 14;
        ctx.fillStyle = 'rgba(23,15,34,0.85)';
        ctx.strokeStyle = wait <= 0 ? '#ff3b4a' : '#5a4a6a';
        ctx.lineWidth = 1.5;
        roundRect(ctx, rx + rw - lw - 8, ry + rh - 26, lw, 18, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wait <= 0 ? '#ff3b4a' : '#9a8aaa';
        ctx.textAlign = 'center';
        ctx.fillText(label, rx + rw - lw / 2 - 8, ry + rh - 13);
      }

      // "[E] HIT" over a monster in reach, and the kill count
      if (me && myName) {
        const m = w.monTarget;
        if (m && !w.target) {
          const mx = sx(m.x);
          const my = sy(m.y);
          if (mx > rx && mx < rx + rw && my > ry && my < ry + rh) {
            const label = '[E] HIT';
            ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
            const pw = ctx.measureText(label).width + 16;
            const px = clamp(mx - pw / 2, rx + 2, rx + rw - pw - 2);
            const py = Math.max(ry + 2, my - 44 * k + Math.sin(t * 0.006) * 2);
            ctx.fillStyle = '#170f22';
            ctx.strokeStyle = '#ffd76a';
            ctx.lineWidth = 1.5;
            roundRect(ctx, px, py, pw, 19, 6); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ffd76a';
            ctx.textAlign = 'center';
            ctx.fillText(label, px + pw / 2, py + 13);
          }
        }
        const kl = `SLAIN ${w.kills}`;
        ctx.font = `${Math.round(10 * Math.max(0.9, k))}px "Geist Mono", ui-monospace, monospace`;
        const kw = ctx.measureText(kl).width + 14;
        ctx.fillStyle = 'rgba(23,15,34,0.85)';
        ctx.strokeStyle = '#5a4a6a';
        ctx.lineWidth = 1.5;
        roundRect(ctx, rx + 8, ry + rh - 26, kw, 18, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#9a8aaa';
        ctx.textAlign = 'center';
        ctx.fillText(kl, rx + 8 + kw / 2, ry + rh - 13);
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
  }, [active, compact, coarse]);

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
    if (key === 'q') { // the ultimate: choke
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantChoke = true;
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
  const handleDown = (e) => { if (hasCursor && !insideRoom(e)) { e.preventDefault(); if (onClose) onClose(); } };
  const handleMove = (e) => { if (hasCursor) e.currentTarget.style.cursor = insideRoom(e) ? 'pointer' : 'default'; };

  // Touch screens: the joystick sets the same keys the keyboard does.
  const stickMove = (v) => {
    const w = world.current;
    if (!w.audio) w.audio = makeAudio();
    if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
    setFocused(true);
    const set = (key, on) => { if (on) w.keys.add(key); else w.keys.delete(key); };
    set('left', v.l); set('right', v.r); set('up', v.u); set('down', v.d); set('run', v.run);
  };
  const stickEnd = () => ['left', 'right', 'up', 'down', 'run'].forEach((key) => world.current.keys.delete(key));
  const tap = (flag) => (e) => {
    e.preventDefault();
    const w = world.current;
    if (!w.audio) w.audio = makeAudio();
    if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
    setFocused(true);
    if (identity.current.name) world.current[flag] = true;
  };

  if (!chatClient) return null;

  const live = focused || coarse; // a touch screen has no keyboard focus to wait for
  const showHint = coarse ? !name : !focused;
  const shut = { display: hidden ? 'none' : undefined };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`game-canvas${live ? '' : ' is-blurred'}`}
        style={{ ...shut, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' }}
        tabIndex={0}
        aria-label="Roaming room: use WASD, the arrow keys or the on-screen joystick, Shift to run, Space to jump, E to attack someone nearby or hit a monster, Q for the choke ultimate"
        onMouseDown={handleDown}
        onMouseMove={handleMove}
        onContextMenu={(e) => { if (coarse) e.preventDefault(); }}
        onKeyDown={(e) => setKey(e, true)}
        onKeyUp={(e) => setKey(e, false)}
        onFocus={() => setFocused(true)}
        onBlur={() => { world.current.keys.clear(); setFocused(false); }}
      />
      {!hidden && !compact && (
        <div className="game-head gm-ui" style={{ top: layout.top - 34, right: layout.right }}>
          <span>{online} online</span>
          {!coarse && <span>wasd move · shift run · space jump · e attack / hit monsters · q choke</span>}
        </div>
      )}
      {coarse && !hidden && (
        <div
          className={`gm-ui gm-controls ${compact ? 'is-dock' : 'is-under'}`}
          style={compact ? undefined : { top: Math.min(layout.top + layout.h + 14, window.innerHeight - 160), right: layout.right, width: layout.w }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Joystick onMove={stickMove} onEnd={stickEnd} />
          <div className="gm-acts">
            <ActBtn cls="gm-choke" label="choke" aria="Choke ultimate" onPress={tap('wantChoke')} />
            <ActBtn cls="gm-jump" label="jump" aria="Jump" onPress={tap('wantJump')} />
            <ActBtn cls="gm-hit" label="hit" aria="Attack or hit a monster" onPress={tap('wantSlam')} />
          </div>
        </div>
      )}
      {showHint && !hidden && (
        <div className="game-hint" aria-hidden="true" style={{ left: layout.cx, top: layout.cy }}>
          {name ? (
            <>
              click to play <span className="game-dot">·</span>
              {['W', 'A', 'S', 'D'].map((c) => <kbd key={c} className="game-key">{c}</kbd>)}
            </>
          ) : (compact ? 'pick a name in the chat tab to play' : 'pick a name in the chat to play')}
        </div>
      )}
    </>
  );
};

export default CommunityGame;