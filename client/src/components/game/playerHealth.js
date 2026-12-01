
import {
  BOSS_SKILLS,
  bossSkillDamage,
  projectileHits,
} from './bossSkills';

export const PLAYER_MAX_HP = 100;
export const RESPAWN_DELAY = 2500;
export const BOSS_SLAM_RADIUS = 1.8;

export function resetPlayerHealth(w) {
  w.health = {
    hp: PLAYER_MAX_HP,
    maxHp: PLAYER_MAX_HP,
    dead: false,
    deathAt: 0,
    hitAt: -Infinity,
    lastAttackId: null,
    rootedUntil: 0,
    encounterId: null,
    projectileHits: new Set(),
    projectilePositions: new Map(),
  };
}

export function ensurePlayerHealth(w) {
  if (!w.health) resetPlayerHealth(w);
  return w.health;
}

export function isPlayerRooted(w, now) {
  return (
    w.mapId === 'boss' &&
    !w.health?.dead &&
    now < (w.health?.rootedUntil || 0)
  );
}

export function damagePlayer(w, amount, now) {
  if (w.mapId !== 'boss') return false;

  if (!Number.isFinite(amount) || amount <= 0) {
    return false;
  }

  const health = ensurePlayerHealth(w);

  if (health.dead) return false;

  health.hp = Math.max(0, health.hp - amount);
  health.hitAt = now;

  w.shakeUntil = now + 250;
  w.shakeAmp = 4;

  if (health.hp === 0) {
    health.dead = true;
    health.deathAt = now;
    health.rootedUntil = 0;

    w.keys.clear();
    w.wantSlam = false;
    w.wantChoke = false;
    w.wantJump = false;
    w.meMoving = false;
  }

  return true;
}

export function checkBossDamage(w, now) {
  if (w.mapId !== 'boss' || !w.me || !w.boss) {
    return;
  }

  const health = ensurePlayerHealth(w);
  const boss = w.boss;

  if (health.encounterId !== boss.encounterId) {
    health.encounterId = boss.encounterId;
    health.lastAttackId = null;
    health.projectileHits = new Set();
    health.projectilePositions = new Map();
    health.rootedUntil = 0;
  }

  if (health.dead || boss.dead) return;

  health.projectileHits ??= new Set();
  health.projectilePositions ??= new Map();

  // Melee, slam and crowd control.
  if (
    boss.state === 'slam' &&
    health.lastAttackId !== boss.attackId
  ) {
    health.lastAttackId = boss.attackId;

    const damage = bossSkillDamage(boss, w.me);

    if (damage > 0) {
      const hit = damagePlayer(w, damage, now);

      if (
        hit &&
        !health.dead &&
        boss.skill === 'bind'
      ) {
        health.rootedUntil =
          now + BOSS_SKILLS.bind.root;

        w.wantJump = false;
      }
    }
  }

  if (health.dead) return;

  // Moving fireball collision.
  const projectiles = boss.projectiles || [];
  const activeIds = new Set();

  for (const p of projectiles) {
    activeIds.add(p.id);

    const previous =
      health.projectilePositions.get(p.id);

    if (
      !health.projectileHits.has(p.id) &&
      projectileHits(p, w.me, previous)
    ) {
      health.projectileHits.add(p.id);

      damagePlayer(w, p.damage, now);
    }

    health.projectilePositions.set(p.id, {
      x: p.x,
      y: p.y,
    });

    if (health.dead) break;
  }

  // Remove expired projectile records.
  for (const id of health.projectilePositions.keys()) {
    if (!activeIds.has(id)) {
      health.projectilePositions.delete(id);
      health.projectileHits.delete(id);
    }
  }
}

export function shouldRespawn(w, now) {
  const health = ensurePlayerHealth(w);

  return (
    health.dead &&
    now - health.deathAt >= RESPAWN_DELAY
  );
}
