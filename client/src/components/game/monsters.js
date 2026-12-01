import { playPunch, playSlam } from './audio';
import { MON_HP, MON_RESPAWN, MON_SPEED, WALL, WCOLS, WROWS } from './constants';
import { spurt } from './effects';
import { clamp } from './helpers';
import { blocked } from './world';

// ---- roaming monsters ----
export const MON_SAVE = 'community-game-monsters';

// Remember the kill count and which monsters are wounded or dead (kept in this browser)
export const saveMons = (w) => {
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
export const loadMons = (w) => {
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

export const freshMonster = (avoid, id) => {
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

export const stepMonsters = (w, dt, t) => {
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

export const hitMonster = (w, m, t) => {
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