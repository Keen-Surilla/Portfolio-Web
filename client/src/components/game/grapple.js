import { WCOLS, WROWS } from './constants';
import { blocked } from './world';

const RANGE = 2.0;
const THROW_WINDUP = 180;
const THROW_FOLLOW = 280;
const CARRY_Z = 0.95;
const TOLERANCE = 0.85;
const feedback = (w, message) => {
  if (w.grabMessage) w.grabMessage(message);
};
const state = (w) => w.grapple || (w.grapple = { links: new Map(), immune: new Map(), flight: null, pending: null, follow: new Map() });
const pos = (w, id) =>
  id === w.id
    ? w.me
    : (() => {
        const p = w.others.get(id);
        return p && { x: p.x * WCOLS, y: p.y * WROWS };
      })();
const send = (w, p) => {
  if (w.subscribed && w.channel) w.channel.send({ type: 'broadcast', event: 'grapple', payload: { ...p, id: w.id } });
};
export const grappleLink = (w, id) => [...state(w).links.values()].find((g) => g.a === id || g.v === id);
export const grappleBusy = (w, id) => !!grappleLink(w, id) || (id === w.id ? !!state(w).flight : !!w.others.get(id)?.grappleAir);
const fighting = (w, id) => w.slams.some((q) => q.a === id || q.v === id);
export function clearGrapple(w) {
  delete w.grapple;
  w.wantGrab = false;
  w.wantThrow = false;
}
function release(w, g, now, dir) {
  const s = state(w);
  s.links.delete(g.v);
  w.sent = { x: null, y: null };
  s.immune.set(g.v, now + 2000);
  if (dir) {
    s.follow.set(g.a, { start: now, dir });
    const a = pos(w, g.a);
    if (g.v !== w.id) {
      const p = w.others.get(g.v);
      if (p && a) {
        p.x = a.x / WCOLS;
        p.y = a.y / WROWS;
        p.tx = p.x;
        p.ty = p.y;
        p.grappleAir = { z: CARRY_Z, age: 0, rest: 0, vz: 3.2 };
        p.airVisual = { z: CARRY_Z, age: 0, rest: 0 };
        p.posAt = now;
        p.vx = 0;
        p.vy = 0;
      }
      return;
    }
    if (a && w.me) {
      w.me.x = a.x;
      w.me.y = a.y;
    }
    const len = Math.hypot(dir.x, dir.y) || 1;
    s.flight = { vx: (dir.x / len) * 8, vy: (dir.y / len) * 8, z: CARRY_Z, vz: 3.2, age: 0, rest: 0 };
  }
}
export function receiveGrapple(w, p, now) {
  if (w.mapId !== 'hall' || !p || !w.others.has(p.id)) return;
  const s = state(w);
  if (p.kind === 'request' && p.v === w.id) {
    const a = pos(w, p.id),
      v = w.me;
    if (
      !a ||
      !v ||
      Math.min(Math.hypot(a.x - v.x, a.y - v.y), Math.hypot(w.others.get(p.id).tx * WCOLS - v.x, w.others.get(p.id).ty * WROWS - v.y)) > RANGE + TOLERANCE ||
      grappleBusy(w, w.id) ||
      grappleBusy(w, p.id) ||
      fighting(w, w.id) ||
      fighting(w, p.id) ||
      (s.immune.get(w.id) || 0) > now ||
      s.pending
    )
      return;
    const g = { a: p.id, v: w.id, token: p.token, start: now, origin: { ...v }, escape: 0, lastDir: '', lastInput: 0 };
    s.links.set(w.id, g);
    send(w, { kind: 'accept', a: g.a, token: g.token });
  } else if (p.kind === 'accept' && typeof p.token === 'string' && w.others.has(p.id) && (p.a === w.id || w.others.has(p.a))) {
    if (p.a === w.id && s.pending?.token !== p.token) return;
    if (grappleBusy(w, p.a) || grappleBusy(w, p.id)) return;
    if (p.a === w.id) {
      s.pending = null;
      feedback(w, 'Carrying — press THROW');
    }
    s.links.set(p.id, { a: p.a, v: p.id, token: p.token, start: now, origin: pos(w, p.id), escape: 0, lastDir: '', lastInput: 0 });
  } else if (p.kind === 'windup') {
    const g = s.links.get(p.v);
    if (g && g.a === p.id && g.token === p.token && Number.isFinite(p.dx) && Number.isFinite(p.dy) && !g.throwStart) {
      g.throwStart = now;
      g.throwDir = { x: p.dx, y: p.dy };
    }
  } else if (p.kind === 'release') {
    const g = s.links.get(p.v);
    if (!g || g.token !== p.token || (p.id !== g.a && p.id !== g.v)) return;
    const dir = p.id === g.a && Number.isFinite(p.dx) && Number.isFinite(p.dy) && Math.hypot(p.dx, p.dy) > 0.1 ? { x: p.dx, y: p.dy } : null;
    release(w, g, now, dir);
  }
}
export function stepGrapple(w, now, dt, dx, dy) {
  const s = state(w);
  const wantGrab = w.wantGrab;
  const wantThrow = w.wantThrow;
  w.wantGrab = false;
  w.wantThrow = false;
  if (w.mapId !== 'hall') return { locked: false, carrying: false };
  for (const [id, f] of s.follow) if (now - f.start >= THROW_FOLLOW) s.follow.delete(id);
  if (s.pending && now > s.pending.until) {
    s.pending = null;
    feedback(w, 'Grab not accepted — move closer and retry');
  }
  for (const g of s.links.values()) {
    if (!pos(w, g.a) || !pos(w, g.v)) release(w, g, now);
  }
  let g = grappleLink(w, w.id);
  if (g && g.v === w.id) {
    const a = pos(w, g.a);
    if (a) {
      const u = Math.min(1, (now - g.start) / 320);
      const e = u * u * (3 - 2 * u);
      const o = g.origin || a;
      w.me.x = o.x + (a.x - o.x) * e;
      w.me.y = o.y + (a.y - o.y) * e;
    }
    const key = `${dx},${dy}`;
    if (now - g.lastInput > 90 && (((dx || dy) && key !== g.lastDir) || w.wantSlam)) {
      g.escape++;
      g.lastInput = now;
    }
    g.lastDir = key;
    w.wantSlam = false;
    w.wantChoke = false;
    w.wantJump = false;
    if (g.escape >= 6) {
      send(w, { kind: 'release', v: g.v, token: g.token });
      release(w, g, now);
    }
    return { locked: true, carrying: false };
  }
  if (s.flight) {
    const f = s.flight;
    f.age += dt;
    if (f.rest > 0) {
      f.rest -= dt;
      if (f.rest <= 0) {
        s.flight = null;
        w.sent = { x: null, y: null };
      }
    } else {
      const nx = w.me.x + f.vx * dt,
        ny = w.me.y + f.vy * dt;
      if (!blocked(nx, w.me.y)) w.me.x = nx;
      else f.vx *= -0.35;
      if (!blocked(w.me.x, ny)) w.me.y = ny;
      else f.vy *= -0.35;
      f.vz -= 18 * dt;
      f.z += f.vz * dt;
      f.vx *= Math.exp(-1.1 * dt);
      f.vy *= Math.exp(-1.1 * dt);
      if (f.z <= 0) {
        f.z = 0;
        if (f.vz < -3 && !f.bounced) {
          f.bounced = true;
          f.vz = 2.2;
          f.vx *= 0.45;
          f.vy *= 0.45;
        } else {
          f.rest = 0.5;
          w.shakeUntil = now + 160;
          w.shakeAmp = 3;
        }
      }
    }
    w.wantSlam = false;
    w.wantChoke = false;
    w.wantJump = false;
    return { locked: true, carrying: false };
  }
  if (g && g.a === w.id) {
    if (wantThrow && !g.throwStart) {
      const dir = dx || dy ? { x: dx, y: dy } : w.dir || { x: 0, y: 1 };
      g.throwStart = now;
      g.throwDir = dir;
      send(w, { kind: 'windup', v: g.v, token: g.token, dx: dir.x, dy: dir.y });
    }
    if (g.throwStart && now - g.throwStart >= THROW_WINDUP) {
      const dir = g.throwDir;
      feedback(w, 'Thrown');
      send(w, { kind: 'release', v: g.v, token: g.token, dx: dir.x, dy: dir.y });
      release(w, g, now, dir);
    }
    w.wantChoke = false;
    w.wantSlam = false;
    w.wantJump = false;
    return { locked: !!g.throwStart, carrying: true };
  }
  if (wantGrab && w.me && !fighting(w, w.id) && !w.transitioning) {
    let target = null,
      best = RANGE;
    w.others.forEach((p, id) => {
      const v = pos(w, id);
      const d = Math.hypot(v.x - w.me.x, v.y - w.me.y);
      if (d < best && !grappleBusy(w, id) && !fighting(w, id) && (s.immune.get(id) || 0) <= now) {
        best = d;
        target = id;
      }
    });
    if (target && !s.pending && w.subscribed) {
      const token = `${w.id}:${now}`;
      s.pending = { token, target, until: now + 1800 };
      feedback(w, 'Grabbing…');
      send(w, { kind: 'request', v: target, token });
      w.wantGrab = false;
    } else if (!target) feedback(w, 'Move closer to a player');
    else if (!w.subscribed) feedback(w, 'Waiting for connection');
  }
  return { locked: false, carrying: false };
}
export function grapplePose(w, id, now) {
  const g = grappleLink(w, id);
  if (!g && id === w.id && state(w).pending?.target) return { carryTarget: state(w).pending.target };
  if (g?.a === id) return { armsUp: 1, carrying: true, carryTarget: g.v, windup: g.throwStart ? Math.min(1, (now - g.throwStart) / THROW_WINDUP) : 0 };
  const follow = state(w).follow.get(id);
  if (follow && now - follow.start < THROW_FOLLOW) return { throwFollow: Math.max(0, 1 - (now - follow.start) / THROW_FOLLOW), throwDir: follow.dir };
  if (g?.v === id) {
    const a = pos(w, g.a);
    if (a) {
      const u = Math.min(1, (now - g.start) / 320),
        e = u * u * (3 - 2 * u),
        o = g.origin || a;
      return { mx: o.x + (a.x - o.x) * e, my: o.y + (a.y - o.y) * e, z: CARRY_Z * e, rot: (Math.PI / 2 + Math.sin(now / 180) * 0.04) * e, armsUp: 0, carried: true };
    }
  }
  const f = id === w.id ? state(w).flight : w.others.get(id)?.airVisual;
  return f ? { z: f.z, rot: f.rest ? 1.2 : Math.PI / 2 + Math.sin(f.age * 5) * 0.65, armsUp: 1 } : {};
}
export function grappleAir(w) {
  const f = state(w).flight;
  return f ? { z: f.z, age: f.age, rest: f.rest, vz: f.vz } : null;
}
