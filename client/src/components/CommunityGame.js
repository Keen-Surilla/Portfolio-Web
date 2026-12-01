import React, { useEffect, useRef, useState } from 'react';
import './CommunityGame.css';
import './CommunityGameTouch.css';
import { chatClient } from '../utils/communitySupabase';
import { avatarSvg } from './avatars';
import { makeArt, renderWorld, drawBanner, drawRunLines } from '../utils/gameArt';
import useMedia from './game/useMedia';
import { Joystick, ActBtn } from './game/TouchControls';
import { VCOLS, VROWS, WCOLS, WROWS, SPEED, SPEED_RUN, JUMP_MS, JUMP_H, NEAR, SLAM_CD, CHOKE_CD, FEAST, isUlt, FREEZE_MS, SEND_MS, BUBBLE_MS, MON_N, PUNCH_CD, WALL, FURNITURE, KEYS } from './game/constants';
import { clamp, num, safeName, safeAvatar, safeText, seedOf, ease } from './game/helpers';
import { makeAudio, playStep, playBump, playJump, playSlam, playPunch, playChoke, playGulp, playBurp, playSizzle, playChime, playHoly } from './game/audio';
import { blocked, spawn } from './game/world';
import { spurt } from './game/effects';
import { loadMons, freshMonster, stepMonsters, hitMonster } from './game/monsters';
import { JAB_N, jabAt, beginFight, fightPose } from './game/fights';
import { measure, roundRect, wrap } from './game/canvasUtils';

// Kept so anything that imports { useMedia } from './CommunityGame' keeps working.
export { useMedia };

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