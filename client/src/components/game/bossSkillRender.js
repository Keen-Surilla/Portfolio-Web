
import { BOSS_SKILLS } from './bossSkills';

const TAU = Math.PI * 2;

const clamp01 = n => Math.max(0, Math.min(1, n));

function circle(g, x, y, radius, fill, stroke) {
  g.beginPath();
  g.arc(x, y, radius, 0, TAU);

  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }

  if (stroke) {
    g.strokeStyle = stroke;
    g.stroke();
  }
}

// Draw the actual animated sword and arm.
export function drawBossSword(g, b, C) {
  const attacking =
    b.skill === 'cleave' &&
    (b.state === 'telegraph' || b.state === 'slam');

  let angle = -.6;

  if (attacking) {
    const facing = b.facing || 0;

    if (b.state === 'telegraph') {
      const progress = clamp01(
        b.timer / (b.castTime || .65)
      );

      angle = facing - 1.3 * progress;
    } else {
      const progress = clamp01(
        b.timer / BOSS_SKILLS.cleave.duration
      );

      angle = facing - 1.3 + progress * 2.6;
    }
  }

  g.save();

  g.translate(11, -24);
  g.rotate(angle);

  // Arm and armor.
  g.fillStyle = C.outline;
  g.fillRect(0, -3, 11, 7);

  g.fillStyle = C.armor;
  g.fillRect(1, -2, 9, 5);

  g.fillStyle = C.light;
  g.fillRect(2, -2, 6, 2);

  // Gauntlet.
  g.fillStyle = C.purple;
  g.fillRect(9, -3, 5, 7);

  // Sword handle.
  g.fillStyle = C.dark;
  g.fillRect(13, -1, 5, 3);

  // Crossguard.
  g.fillStyle = C.silver;
  g.fillRect(17, -5, 3, 11);

  // Large crimson blade.
  g.fillStyle = C.outline;
  g.beginPath();
  g.moveTo(20, -4);
  g.lineTo(35, -3);
  g.lineTo(40, 0);
  g.lineTo(35, 4);
  g.lineTo(20, 4);
  g.closePath();
  g.fill();

  g.fillStyle = C.blade;
  g.beginPath();
  g.moveTo(20, -3);
  g.lineTo(35, -2);
  g.lineTo(38, 0);
  g.lineTo(35, 3);
  g.lineTo(20, 3);
  g.closePath();
  g.fill();

  g.fillStyle = C.bladeLight;
  g.fillRect(21, -2, 14, 1);

  g.restore();
}

function drawCleave(g, b, x, y, T) {
  const facing = b.facing || 0;
  const radius = BOSS_SKILLS.cleave.range * T;

  if (b.state === 'telegraph') {
    const progress = clamp01(
      b.timer / (b.castTime || .65)
    );

    g.fillStyle = 'rgba(255,50,60,.18)';
    g.strokeStyle = '#ff6555';
    g.lineWidth = 2;

    g.beginPath();
    g.moveTo(x, y);

    g.arc(
      x, y, radius,
      facing - Math.PI / 3,
      facing + Math.PI / 3
    );

    g.closePath();
    g.fill();
    g.stroke();

    g.globalAlpha = progress * .6;
    g.fill();
    g.globalAlpha = 1;
  }

  if (b.state === 'slam') {
    const progress = clamp01(
      b.timer / BOSS_SKILLS.cleave.duration
    );

    const angle = facing - 1.3 + progress * 2.6;

    g.globalAlpha = 1 - progress * .6;

    g.strokeStyle = '#ff5545';
    g.lineWidth = T * .35;

    g.beginPath();
    g.arc(
      x, y - T * 1.3,
      radius,
      angle - .85,
      angle + .1
    );
    g.stroke();

    g.strokeStyle = '#ffdd99';
    g.lineWidth = T * .08;

    g.beginPath();
    g.arc(
      x, y - T * 1.3,
      radius + T * .1,
      angle - .7,
      angle + .1
    );
    g.stroke();
  }
}

function drawFireball(g, x, y, radius, angle, t) {
  g.save();

  g.translate(x, y);
  g.rotate(angle);

  // Animated flame trail.
  for (let i = 0; i < 8; i++) {
    const flicker =
      Math.sin(t * .025 + i * 1.7) * radius * .3;

    const size = radius * (1 - i / 9);

    g.globalAlpha = 1 - i / 9;
    g.fillStyle = i % 2 ? '#ff6633' : '#dc3024';

    g.fillRect(
      -i * radius * .65 - size,
      flicker - size / 2,
      size * 1.5,
      size
    );
  }

  g.globalAlpha = 1;

  circle(g, 0, 0, radius * 1.15,
    'rgba(255,75,20,.25)');

  circle(g, 0, 0, radius, '#e83b20');
  circle(g, 0, 0, radius * .75, '#ff9838');
  circle(g, 0, 0, radius * .4, '#fff2b0');

  g.restore();
}

function drawBind(g, b, sx, sy, T, t) {
  const x = sx(b.slamX);
  const y = sy(b.slamY);
  const radius = BOSS_SKILLS.bind.radius * T;

  const active = b.state === 'slam';

  g.lineWidth = 2;

  circle(
    g, x, y, radius,
    active
      ? 'rgba(160,65,255,.35)'
      : 'rgba(130,40,220,.15)',
    '#bc75ff'
  );

  g.setLineDash([6, 5]);

  circle(
    g, x, y, radius * .78,
    null, '#c99aff'
  );

  g.setLineDash([]);

  // Rotating magic symbols.
  for (let i = 0; i < 8; i++) {
    const angle = i / 8 * TAU + t * .0008;

    const px = x + Math.cos(angle) * radius * .85;
    const py = y + Math.sin(angle) * radius * .85;

    g.save();
    g.translate(px, py);
    g.rotate(angle + Math.PI / 4);

    g.strokeStyle = '#e0b4ff';
    g.strokeRect(-4, -4, 8, 8);

    g.restore();
  }

  // Shadow spikes emerge when the spell activates.
  if (active) {
    const progress = clamp01(b.timer / .18);

    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * TAU;

      const px = x + Math.cos(angle) * radius * .85;
      const py = y + Math.sin(angle) * radius * .85;

      g.fillStyle = '#a858ed';

      g.beginPath();
      g.moveTo(px - T * .15, py);
      g.lineTo(px, py - T * 1.2 * progress);
      g.lineTo(px + T * .15, py);
      g.closePath();
      g.fill();
    }
  }
}

export function drawBossSkills(g, b, sx, sy, T, t) {
  if (!b || b.dead) return;

  g.save();

  const x = sx(b.x);
  const y = sy(b.y);

  if (
    b.state === 'telegraph' ||
    b.state === 'slam'
  ) {
    if (b.skill === 'cleave') {
      drawCleave(g, b, x, y, T);
    }

    if (b.skill === 'bind') {
      drawBind(g, b, sx, sy, T, t);
    }

    if (
      b.skill === 'fireball' &&
      b.state === 'telegraph'
    ) {
      const progress = clamp01(
        b.timer / (b.castTime || .85)
      );

      const angle = b.facing || 0;

      drawFireball(
        g,
        x + Math.cos(angle) * T,
        y - T * 1.6 + Math.sin(angle) * T,
        T * (.1 + progress * .3),
        angle,
        t
      );
    }
  }

  // Draw synchronized moving projectiles.
  for (const p of b.projectiles || []) {
    drawFireball(
      g,
      sx(p.x),
      sy(p.y) - T * .45,
      T * .3,
      Math.atan2(p.vy, p.vx),
      t
    );
  }

  g.restore();
}

export function drawRootedPlayer(g, w, sx, sy, T, t) {
  if (
    !w.me ||
    w.health?.dead ||
    t >= (w.health?.rootedUntil || 0)
  ) return;

  const x = sx(w.me.x);
  const y = sy(w.me.y);

  g.save();

  // Purple binding circle.
  g.strokeStyle = '#cb8aff';
  g.lineWidth = 2;

  g.beginPath();
  g.ellipse(
    x, y,
    T * .65, T * .3,
    0, 0, TAU
  );
  g.stroke();

  // Animated chains.
  for (let i = 0; i < 7; i++) {
    const angle = i / 7 * TAU + t * .002;

    const px = x + Math.cos(angle) * T * .4;
    const py = y - T * .25 +
      Math.sin(angle) * T * .2;

    g.save();
    g.translate(px, py);
    g.rotate(angle);

    g.strokeStyle = '#b46bf5';
    g.strokeRect(-4, -2, 8, 4);

    g.restore();
  }

  const seconds = Math.max(
    0,
    (w.health.rootedUntil - t) / 1000
  );

  g.font = 'bold 10px monospace';
  g.textAlign = 'center';
  g.lineWidth = 3;
  g.strokeStyle = '#151020';
  g.fillStyle = '#e1b5ff';

  const label = `ROOTED ${seconds.toFixed(1)}s`;

  g.strokeText(label, x, y + T * .65);
  g.fillText(label, x, y + T * .65);

  g.restore();
}
