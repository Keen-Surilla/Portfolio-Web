
export const PLAYER_MAX_HP = 100;
export const RESPAWN_DELAY = 2500;
export const BOSS_SLAM_RADIUS = 1.8;

const BOSS_DAMAGE = {
  1: 20,
  2: 30,
  3: 40,
};

export function resetPlayerHealth(w) {
  w.health = {
    hp: PLAYER_MAX_HP,
    maxHp: PLAYER_MAX_HP,
    dead: false,
    deathAt: 0,
    hitAt: -Infinity,
    lastAttackId: null,
  };
}

export function ensurePlayerHealth(w) {
  if (!w.health) resetPlayerHealth(w);
  return w.health;
}

export function damagePlayer(w, amount, now) {
  if (w.mapId !== 'boss') return false;
  if (!Number.isFinite(amount) || amount <= 0) return false;

  const health = ensurePlayerHealth(w);

  if (health.dead) return false;

  health.hp = Math.max(0, health.hp - amount);
  health.hitAt = now;

  w.shakeUntil = now + 250;
  w.shakeAmp = 4;

  if (health.hp === 0) {
    health.dead = true;
    health.deathAt = now;

    w.keys.clear();
    w.wantSlam = false;
    w.wantChoke = false;
    w.wantJump = false;
    w.meMoving = false;
  }

  return true;
}

export function checkBossDamage(w, now) {
  if (w.mapId !== 'boss' || !w.me || !w.boss) return;

  const health = ensurePlayerHealth(w);
  const boss = w.boss;

  if (health.dead || boss.dead) return;
  if (boss.state !== 'slam') return;

  // Each attack can damage the player only once.
  if (health.lastAttackId === boss.attackId) return;

  health.lastAttackId = boss.attackId;

  const distance = Math.hypot(
    w.me.x - boss.slamX,
    w.me.y - boss.slamY
  );

  if (distance > BOSS_SLAM_RADIUS) return;

  damagePlayer(
    w,
    BOSS_DAMAGE[boss.phase] ?? BOSS_DAMAGE[1],
    now
  );
}

export function shouldRespawn(w, now) {
  const health = ensurePlayerHealth(w);

  return (
    health.dead &&
    now - health.deathAt >= RESPAWN_DELAY
  );
}
