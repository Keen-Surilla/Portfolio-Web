
import {
  WCOLS,
  WROWS,
  PUNCH_CD,
  CHOKE_CD,
} from './constants';
import {
  BOSS_SKILLS,
  chooseBossSkill,
  beginBossSkill,
  releaseBossSkill,
  updateBossProjectiles,
} from './bossSkills';
export const BOSS_ATTACK_RANGE = 2;
export const BOSS_NORMAL_DAMAGE = 25;
export const BOSS_ULT_DAMAGE = 150;
export const BOSS_RESET_SECONDS = 10;


function createEncounterId() {
  if (
    typeof window !== 'undefined' &&
    window.crypto &&
    typeof window.crypto.randomUUID === 'function'
  ) {
    return window.crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
    /[xy]/g,
    (c) => {
      const r = Math.floor(Math.random() * 16);
      const v = c === 'x' ? r : (r & 0x3) | 0x8;

      return v.toString(16);
    }
  );
}


export const makeBoss = (n = 1, attackId = 0) => ({
  x: WCOLS / 2,
  y: 5,
  hp: 600 + 400 * n,
  maxHp: 600 + 400 * n,
  phase: 1,
  state: 'chase',
  timer: 0,
  slamX: 0,
  slamY: 0,
  attackId,
  moving: false,
  dead: false,
  hitId: 0,
  encounterId: createEncounterId(),
  cooldowns: {},
  skill: null,
  lastSkill: null,
  facing: 0,
  castTime: 1,
  projectiles: [],
  moving: false, 
});

export const bossHost = (w) =>
  [w.id, ...w.others.keys()].sort()[0];

// Boss movement and attack state machine

export function updateBoss(b, players, dt) {
  if (b.dead) return b;
  b.moving = false;

  updateBossProjectiles(b, dt);

  if (!players.length) return b;

  const ratio = b.hp / b.maxHp;

  b.phase =
    ratio > .66 ? 1 :
    ratio > .33 ? 2 : 3;

  b.timer += dt;

  if (b.state === 'chase') {
    const p = players.reduce((a, p) =>
      Math.hypot(p.x - b.x, p.y - b.y) <
      Math.hypot(a.x - b.x, a.y - b.y)
        ? p
        : a
    );

    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const distance = Math.hypot(dx, dy);

    b.facing = Math.atan2(dy, dx);

    const recovery =
      b.phase === 3 ? 1.4 :
      b.phase === 2 ? 2 :
      2.5;

    if (b.timer >= recovery) {
      const skill = chooseBossSkill(b, distance);

      if (skill) {
        beginBossSkill(b, skill, p);
        return b;
      }
    }

    const step = Math.min(
      Math.max(0, distance - 1.4),
      (1.25 + b.phase * .375) * dt
    );

   if (distance > 0 && step > 0) {
  b.x += dx / distance * step;
  b.y += dy / distance * step;

  b.moving = true;
}

  } else if (b.state === 'telegraph') {
    if (b.timer >= (b.castTime || 1)) {
      releaseBossSkill(b);
    }

  } else if (b.state === 'slam') {
    const skill = BOSS_SKILLS[b.skill] ||
      BOSS_SKILLS.slam;

    if (b.timer >= skill.duration) {
      b.state = 'chase';
      b.timer = 0;
      b.skill = null;
    }
  }

  return b;
}


// Send authoritative boss state
function broadcastBoss(w) {
  if (!w.channel || !w.subscribed || !w.boss) return;

  w.channel.send({
    type: 'broadcast',
    event: 'boss-state',
    payload: {
      id: w.id,
      boss: { ...w.boss },
    },
  });
}

// Host validates incoming player attacks
export function receiveBossAttack(w, payload, now) {
  if (
    w.mapId !== 'boss' ||
    !w.bossReady ||
    bossHost(w) !== w.id ||
    !w.boss ||
    w.boss.dead ||
    !payload
  ) return false;

  const b = w.boss;
  const { id, kind, encounterId } = payload;

  if (encounterId !== b.encounterId) return false;

  if (kind !== 'normal' && kind !== 'ultimate') {
    return false;
  }

  let player;

  if (id === w.id) {
    if (w.health?.dead) return false;
    player = w.me;
  } else {
    const remote = w.others.get(id);

    if (!remote) return false;

    player = {
      x: remote.tx * WCOLS,
      y: remote.ty * WROWS,
    };
  }

  if (!player) return false;

  const distance = Math.hypot(
    player.x - b.x,
    player.y - b.y
  );

  if (distance > BOSS_ATTACK_RANGE) {
    return false;
  }

  // Independent cooldowns per player
  b.cooldowns ??= {};

  const key = `${id}:${kind}`;

  const cooldown =
    kind === 'ultimate'
      ? CHOKE_CD
      : PUNCH_CD;

  if ((b.cooldowns[key] || 0) > 0) {
    return false;
  }

  b.cooldowns[key] = cooldown / 1000;

  const damage =
    kind === 'ultimate'
      ? BOSS_ULT_DAMAGE
      : BOSS_NORMAL_DAMAGE;

  b.hp = Math.max(0, b.hp - damage);
  b.hitId = (b.hitId || 0) + 1;

  const ratio = b.hp / b.maxHp;

  b.phase =
    ratio > .66 ? 1 :
    ratio > .33 ? 2 : 3;

if (b.hp === 0) {
  b.dead = true;
  b.state = 'defeated';
  b.timer = 0;
  b.projectiles = [];
  b.moving = false; // ADD HERE
}
  broadcastBoss(w);

  return true;
}

// Local player requests an attack
export function attackBoss(w, kind, now) {
  if (
    w.mapId !== 'boss' ||
    !w.me ||
    !w.boss ||
    w.boss.dead ||
    w.health?.dead ||
    !w.subscribed ||
    !w.bossReady ||
    !w.channel
  ) return false;

  const distance = Math.hypot(
    w.me.x - w.boss.x,
    w.me.y - w.boss.y
  );

  if (distance > BOSS_ATTACK_RANGE) {
    return false;
  }

  const ultimate = kind === 'ultimate';

  const last = ultimate
    ? w.lastChoke
    : w.lastPunch;

  const cooldown = ultimate
    ? CHOKE_CD
    : PUNCH_CD;

  if (now - (last ?? -Infinity) < cooldown) {
    return false;
  }

  const payload = {
    id: w.id,
    kind,
    encounterId: w.boss.encounterId,
  };

  if (bossHost(w) === w.id) {
    if (!receiveBossAttack(w, payload, now)) {
      return false;
    }
  } else {
    w.channel.send({
      type: 'broadcast',
      event: 'boss-attack',
      payload,
    });
  }

  if (ultimate) {
    w.lastChoke = now;
  } else {
    w.lastPunch = now;
  }

  w.punchAt = now;

  return true;
}

// Host simulation
export function tickBoss(w, dt, now) {
  if (
    !w.me ||
    !w.subscribed ||
    !w.bossReady ||
    bossHost(w) !== w.id
  ) return;

  if (!w.boss) {
    w.boss = makeBoss(w.others.size + 1);
  }

  const b = w.boss;

  // Cooldowns use elapsed seconds so they survive
  // host migration without comparing local clocks.
  for (const key of Object.keys(b.cooldowns || {})) {
    b.cooldowns[key] -= dt;

    if (b.cooldowns[key] <= 0) {
      delete b.cooldowns[key];
    }
  }

  if (b.dead) {
    b.timer += dt;

    if (b.timer >= BOSS_RESET_SECONDS) {
      w.boss = makeBoss(
        w.others.size + 1,
        b.attackId
      );

      broadcastBoss(w);
    }
  } else {
    const max = 600 + 400 * (w.others.size + 1);

    if (max > b.maxHp) {
      b.hp += max - b.maxHp;
      b.maxHp = max;
    }

    const players = [
      ...(w.health?.dead ? [] : [w.me]),
      ...Array.from(w.others.values(), p => ({
        x: p.tx * WCOLS,
        y: p.ty * WROWS,
      })),
    ];

    updateBoss(b, players, dt);
  }

  if (now - (w.bossSent ?? -Infinity) >= 100) {
    w.bossSent = now;
    broadcastBoss(w);
  }
}

// Receive synchronized state
export function receiveBoss(w, payload) {
  const b = payload?.boss;

  if (
    !b ||
    payload.id !== bossHost(w) ||
    ![
      'chase',
      'telegraph',
      'slam',
      'defeated',
    ].includes(b.state) ||
    ![
      'x', 'y', 'hp', 'maxHp',
      'phase', 'timer', 'slamX',
      'slamY', 'attackId',
    ].every(k => Number.isFinite(b[k])) ||
    b.x < 0 ||
    b.x > WCOLS ||
    b.y < 0 ||
    b.y > WROWS ||
    b.maxHp <= 0 ||
    b.hp < 0 ||
    b.hp > b.maxHp
  ) return;

  w.boss = {
    ...b,
    cooldowns: { ...b.cooldowns },
  };
}
