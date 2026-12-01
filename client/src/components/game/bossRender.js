
export function drawBoss(g, b, sx, sy, T, t) {
  if (!b) return;

  g.save();

  // Attack warning and slam area
  if (b.state === 'telegraph' || b.state === 'slam') {
    g.beginPath();
    g.arc(sx(b.slamX), sy(b.slamY), T * 1.8, 0, Math.PI * 2);

    g.fillStyle = b.state === 'slam'
      ? 'rgba(255,125,45,.55)'
      : 'rgba(220,30,40,.25)';

    g.fill();
    g.strokeStyle = '#ff5555';
    g.lineWidth = 2;
    g.stroke();
  }

  g.translate(sx(b.x), sy(b.y));
  g.scale(T, T);

  const r = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };

  // Shadow
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.beginPath();
  g.ellipse(0, 0, .85, .28, 0, 0, Math.PI * 2);
  g.fill();

  // Movement animation
  const bob = b.state === 'chase'
    ? Math.sin(t * .009) * .05
    : 0;

  g.translate(0, bob);

  // Legs
  r(-.55, -.85, .4, .85, '#30232e');
  r(.15, -.85, .4, .85, '#30232e');

  // Body and arms
  r(-.68, -1.65, 1.36, 1.15, '#50303a');
  r(-.9, -1.55, .3, .85, '#82616a');
  r(.6, -1.55, .3, .85, '#82616a');

  // Head and horns
  r(-.45, -2.15, .9, .7, '#30232e');
  r(-.65, -2.35, .22, .65, '#c4a17b');
  r(.43, -2.35, .22, .65, '#c4a17b');

  // Glowing eyes
  r(-.3, -1.95, .19, .12, '#ff6347');
  r(.11, -1.95, .19, .12, '#ff6347');

  // Chest emblem
  r(-.15, -1.25, .3, .35, '#d34b37');

  g.restore();
}

// Independent boss HUD
export function drawBossHUD(g, b, rx, ry, rw) {
  if (!b || b.maxHp <= 0) return;

  g.save();

  const width = Math.min(rw * .85, 420);
  const x = rx + (rw - width) / 2;
  const y = ry + 38;
  const padding = 10;
  const barWidth = width - padding * 2;

  const ratio = Math.max(
    0,
    Math.min(1, b.hp / b.maxHp)
  );

  // HUD background
  g.fillStyle = 'rgba(23,15,22,.92)';
  g.fillRect(x, y, width, 60);

  // Border
  g.strokeStyle = '#755044';
  g.lineWidth = 1;
  g.strokeRect(x, y, width, 60);

  // Boss name
  g.font = 'bold 11px monospace';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#f1d4c1';
  g.fillText('DREAD KING', x + padding, y + 13);

  // Current phase
  g.textAlign = 'right';
  g.fillStyle = '#e5b97e';
  g.fillText(
    `PHASE ${b.phase}`,
    x + width - padding,
    y + 13
  );

  // Health bar background
  g.fillStyle = '#513039';
  g.fillRect(x + padding, y + 25, barWidth, 10);

  // Health bar fill
  g.fillStyle = '#c83c43';
  g.fillRect(
    x + padding,
    y + 25,
    barWidth * ratio,
    10
  );

  // Health bar highlight
  g.fillStyle = 'rgba(255,255,255,.15)';
  g.fillRect(
    x + padding,
    y + 25,
    barWidth * ratio,
    2
  );

  // Numerical HP
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = 'bold 11px monospace';

  g.fillText(
    `${Math.ceil(b.hp).toLocaleString()} / ${b.maxHp.toLocaleString()} HP`,
    rx + rw / 2,
    y + 48
  );

  g.restore();
}
