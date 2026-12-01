
import { WCOLS, WROWS } from './constants';

export const BOSS_SKILLS = {
  cleave: {
    name: 'Crimson Cleave',
    damage: 25,
    range: 2.5,
    windup: .65,
    duration: .45,
  },
  fireball: {
    name: 'Infernal Fireball',
    damage: 15,
    range: 12,
    windup: .85,
    duration: .45,
    speed: 7,
  },
  bind: {
    name: 'Shadow Bind',
    damage: 10,
    radius: 3,
    windup: 1.1,
    duration: .5,
    root: 1500,
  },
  slam: {
    name: 'Earthshatter',
    radius: 1.8,
    windup: 1,
    duration: .35,
  },
};

export function chooseBossSkill(b, distance) {
  const available = [];

  if (distance <= 2.5) {
    available.push('cleave', 'cleave', 'slam');
  } else if (distance <= 5) {
    available.push('slam', 'fireball');
  } else if (distance <= 12) {
    available.push('fireball', 'fireball');
  }

  if (b.phase >= 2 && distance <= 8) {
    available.push('bind');
  }

  if (available.length > 1) {
    const alternatives = available.filter(
      skill => skill !== b.lastSkill
    );

    if (alternatives.length) {
      return alternatives[
        Math.floor(Math.random() * alternatives.length)
      ];
    }
  }

  return available[
    Math.floor(Math.random() * available.length)
  ] || null;
}

export function beginBossSkill(b, skill, target) {
  b.skill = skill;
  b.lastSkill = skill;
  b.state = 'telegraph';
  b.timer = 0;
  b.attackId++;

  b.slamX = target.x;
  b.slamY = target.y;

  b.facing = Math.atan2(
    target.y - b.y,
    target.x - b.x
  );

  b.castTime =
    BOSS_SKILLS[skill].windup *
    (b.phase === 3 ? .8 : 1);
}

export function releaseBossSkill(b) {
  b.state = 'slam';
  b.timer = 0;

  if (b.skill !== 'fireball') return;

  b.projectiles ??= [];

  const angles = b.phase === 3
    ? [-.25, 0, .25]
    : [0];

  angles.forEach((offset, index) => {
    const angle = b.facing + offset;

    b.projectiles.push({
      id: `${b.attackId}:${index}`,
      x: b.x,
      y: b.y,
      vx: Math.cos(angle) * BOSS_SKILLS.fireball.speed,
      vy: Math.sin(angle) * BOSS_SKILLS.fireball.speed,
      life: 2.2,
      damage: BOSS_SKILLS.fireball.damage,
    });
  });

  b.projectiles = b.projectiles.slice(-24);
}

export function updateBossProjectiles(b, dt) {
  b.projectiles ??= [];

  b.projectiles = b.projectiles.filter(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    return (
      p.life > 0 &&
      p.x >= 0 &&
      p.x <= WCOLS &&
      p.y >= 0 &&
      p.y <= WROWS
    );
  });
}

export function insideCleave(b, player) {
  const dx = player.x - b.x;
  const dy = player.y - b.y;

  const distance = Math.hypot(dx, dy);

  if (distance > BOSS_SKILLS.cleave.range) {
    return false;
  }

  if (distance < .25) return true;

  const angle = Math.atan2(dy, dx);

  const difference = Math.atan2(
    Math.sin(angle - b.facing),
    Math.cos(angle - b.facing)
  );

  return Math.abs(difference) <= Math.PI / 3;
}

export function bossSkillDamage(b, player) {
  const skill = b.skill || 'slam';

  if (skill === 'fireball') return 0;

  if (skill === 'cleave') {
    return insideCleave(b, player)
      ? BOSS_SKILLS.cleave.damage
      : 0;
  }

  const distance = Math.hypot(
    player.x - b.slamX,
    player.y - b.slamY
  );

  if (skill === 'bind') {
    return distance <= BOSS_SKILLS.bind.radius
      ? BOSS_SKILLS.bind.damage
      : 0;
  }

  if (distance <= BOSS_SKILLS.slam.radius) {
    return 10 + b.phase * 10;
  }

  return 0;
}

// Segment collision prevents fast projectiles
// from passing through players between updates.
export function projectileHits(p, player, previous) {
  const ax = previous?.x ?? p.x;
  const ay = previous?.y ?? p.y;

  const dx = p.x - ax;
  const dy = p.y - ay;

  const length = dx * dx + dy * dy;

  const progress = length > 0
    ? Math.max(0, Math.min(1,
        ((player.x - ax) * dx +
         (player.y - ay) * dy) / length
      ))
    : 0;

  return Math.hypot(
    player.x - (ax + dx * progress),
    player.y - (ay + dy * progress)
  ) <= .65;
}
