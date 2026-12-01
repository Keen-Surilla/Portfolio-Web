
const MAX_PARTICLES = 180;
const MAX_NUMBERS = 24;

function getEffects(w) {
  if (!w.bossEffects) {
    w.bossEffects = {
      encounterId: null,
      hp: null,
      attackId: null,
      dead: false,
      hitAt: -Infinity,
      particles: [],
      numbers: [],
      waves: [],
    };
  }

  return w.bossEffects;
}

function burst(fx, x, y, count, colors, power = 1) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (1 + Math.random() * 3) * power;
    const life = .25 + Math.random() * .55;

    fx.particles.push({
      x,
      y,
      z: .5 + Math.random() * 1.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      vz: 1 + Math.random() * 4,
      size: .04 + Math.random() * .08,
      color: colors[i % colors.length],
      life,
      maxLife: life,
    });
  }

  if (fx.particles.length > MAX_PARTICLES) {
    fx.particles.splice(
      0,
      fx.particles.length - MAX_PARTICLES
    );
  }
}

export function resetBossEffects(w) {
  w.bossEffects = null;
}

export function updateBossEffects(w, dt, t) {
  if (w.mapId !== 'boss' || !w.boss) {
    resetBossEffects(w);
    return;
  }

  const b = w.boss;
  const fx = getEffects(w);

  // Initialize without displaying false damage
  // when joining an existing encounter.
  if (fx.encounterId !== b.encounterId || fx.hp === null) {
    fx.encounterId = b.encounterId;
    fx.hp = b.hp;
    fx.attackId = null;
    fx.dead = b.dead;
    fx.hitAt = -Infinity;
    fx.particles = [];
    fx.numbers = [];
    fx.waves = [];
  }

  // Detect damage from synchronized boss HP.
  if (b.hp < fx.hp) {
    const damage = fx.hp - b.hp;
    const ultimate = damage >= 150;

    fx.hitAt = t;

    fx.numbers.push({
      x: b.x + (Math.random() - .5) * .7,
      y: b.y,
      damage,
      ultimate,
      life: 1.1,
      maxLife: 1.1,
    });

    if (fx.numbers.length > MAX_NUMBERS) {
      fx.numbers.shift();
    }

    burst(
      fx,
      b.x,
      b.y,
      ultimate ? 36 : 12,
      ultimate
        ? ['#ff5545', '#ffac65', '#fff0c0', '#c85cff']
        : ['#ffd76a', '#ffffff', '#ffac65'],
      ultimate ? 1.7 : 1
    );

    fx.waves.push({
      x: b.x,
      y: b.y,
      kind: 'slash',
      color: ultimate ? '#ff5545' : '#fff0c0',
      radius: ultimate ? 1.8 : .9,
      life: .25,
      maxLife: .25,
    });

    if (ultimate) {
      fx.waves.push({
        x: b.x,
        y: b.y,
        kind: 'ring',
        color: '#c85cff',
        radius: 2.5,
        life: .55,
        maxLife: .55,
      });
    }
  }

  fx.hp = b.hp;

  // Boss slam impact, once per attack.
  if (
  !b.dead &&
  (b.skill === 'slam' || !b.skill) &&
  b.state === 'slam' &&
  fx.attackId !== b.attackId
) {
    fx.attackId = b.attackId;

    const color =
      b.phase === 3 ? '#ff3333' :
      b.phase === 2 ? '#ff7733' :
      '#ffac65';

    fx.waves.push({
      x: b.slamX,
      y: b.slamY,
      kind: 'ring',
      color,
      radius: 1.8,
      life: .45,
      maxLife: .45,
    });

    burst(
      fx,
      b.slamX,
      b.slamY,
      28,
      [color, '#ffd76a', '#59404a', '#302447'],
      1.3
    );
  }

  // Boss disintegration.
  if (b.dead && !fx.dead) {
    burst(
      fx,
      b.x,
      b.y,
      75,
      ['#65469a', '#c85cff', '#64eaff', '#8971bf'],
      2
    );

    fx.waves.push({
      x: b.x,
      y: b.y,
      kind: 'ring',
      color: '#c85cff',
      radius: 3.5,
      life: .9,
      maxLife: .9,
    });
  }

  fx.dead = b.dead;

  // Update particles.
  fx.particles = fx.particles.filter(p => {
    p.life -= dt;

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vz -= 10 * dt;

    if (p.z < 0) {
      p.z = 0;
      p.vz = 0;
      p.vx *= .85;
      p.vy *= .85;
    }

    return p.life > 0;
  });

  fx.numbers = fx.numbers.filter(n => {
    n.life -= dt;
    return n.life > 0;
  });

  fx.waves = fx.waves.filter(q => {
    q.life -= dt;
    return q.life > 0;
  });
}

// Temporary brightness and recoil after taking damage.
export function bossHitReaction(w, t) {
  const elapsed = t - (w.bossEffects?.hitAt ?? -Infinity);

  if (elapsed < 0 || elapsed > 180) {
    return {
      flash: 0,
      recoil: 0,
    };
  }

  const strength = 1 - elapsed / 180;

  return {
    flash: strength,
    recoil: Math.sin(elapsed * .065) * strength,
  };
}

// Render world-space combat effects.
export function drawBossEffects(g, w, sx, sy, T) {
  const fx = w.bossEffects;

  if (!fx) return;

  g.save();

  // Shockwaves and slashes.
  fx.waves.forEach(q => {
    const progress = 1 - q.life / q.maxLife;

    const x = sx(q.x);
    const y = sy(q.y);

    const radius =
      Math.max(.05, progress * q.radius) * T;

    g.globalAlpha = 1 - progress;
    g.strokeStyle = q.color;

    g.lineWidth = Math.max(
      1,
      T * .07 * (1 - progress)
    );

    g.beginPath();

    if (q.kind === 'slash') {
      g.ellipse(
        x,
        y - T * 1.3,
        radius,
        radius * .65,
        -.65,
        -.9,
        Math.PI * 1.15
      );
    } else {
      g.ellipse(
        x,
        y,
        radius,
        radius * .65,
        0,
        0,
        Math.PI * 2
      );
    }

    g.stroke();
  });

  // Pixel-art particles.
  fx.particles.forEach(p => {
    const size = Math.max(
      2,
      Math.round(p.size * T)
    );

    g.globalAlpha = Math.min(
      1,
      p.life / p.maxLife * 2
    );

    g.fillStyle = p.color;

    g.fillRect(
      Math.round(sx(p.x)),
      Math.round(sy(p.y) - p.z * T),
      size,
      size
    );
  });

  g.restore();
}

// Render damage numbers separately above the boss.
export function drawBossDamageNumbers(
  g, w, sx, sy, T, rx, ry, rw, rh
) {
  const fx = w.bossEffects;

  if (!fx) return;

  g.save();

  g.beginPath();
  g.rect(rx, ry, rw, rh);
  g.clip();

  g.textAlign = 'center';
  g.textBaseline = 'middle';

  fx.numbers.forEach(n => {
    const progress = 1 - n.life / n.maxLife;

    const x = Math.max(
      rx + 25,
      Math.min(rx + rw - 25, sx(n.x))
    );

    const y = Math.max(
      ry + 55,
      sy(n.y) - T * (2.5 + progress * 1.3)
    );

    const baseSize = n.ultimate ? 23 : 16;

    const pop =
      1 + Math.max(0, 1 - progress * 6) * .25;

    g.globalAlpha = Math.min(1, n.life * 3);

    g.font =
      `bold ${Math.round(baseSize * pop)}px monospace`;

    g.lineWidth = 3;
    g.strokeStyle = '#151020';

    g.fillStyle = n.ultimate
      ? '#ff645d'
      : '#ffd76a';

    const label = `-${n.damage}`;

    g.strokeText(label, x, y);
    g.fillText(label, x, y);

    if (n.ultimate) {
      g.font = 'bold 9px monospace';
      g.fillStyle = '#ffac65';

      g.strokeText('HEAVY HIT', x, y + 18);
      g.fillText('HEAVY HIT', x, y + 18);
    }
  });

  g.restore();
}
