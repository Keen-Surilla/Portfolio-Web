
const COLORS = {
  outline: '#151020',
  shadow: '#21182f',
  dark: '#302447',
  armor: '#49366e',
  purple: '#65469a',
  light: '#8971bf',
  silver: '#a39bbd',
  cyan: '#64eaff',
  glow: '#c5faff',
  blade: '#ff5545',
  bladeLight: '#ffac65',
};

export function drawBoss(g, b, sx, sy, T, t) {
  if (!b) return;

  const x = sx(b.x);
  const y = sy(b.y);

  g.save();

  // Attack warning and slam area
  if (b.state === 'telegraph' || b.state === 'slam') {
    g.beginPath();
    g.arc(
      sx(b.slamX),
      sy(b.slamY),
      T * 1.8,
      0,
      Math.PI * 2
    );

    g.fillStyle = b.state === 'slam'
      ? 'rgba(255,125,45,.55)'
      : 'rgba(220,30,40,.25)';

    g.fill();
    g.strokeStyle = '#ff5555';
    g.lineWidth = 2;
    g.stroke();
  }

  // Ground shadow
  g.fillStyle = 'rgba(0,0,0,.45)';
  g.beginPath();
  g.ellipse(x, y, T * .9, T * .25, 0, 0, Math.PI * 2);
  g.fill();

  // Pixel-art coordinate system
  const pixel = T / 10;
  const bob = Math.sin(t * .004) * T * .09;

  g.translate(
    Math.round(x),
    Math.round(y + bob)
  );

  g.scale(pixel, pixel);
  g.imageSmoothingEnabled = false;

  const p = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };

  const C = COLORS;

  // Torn floating cape
  p(-10, -25, 20, 15, C.outline);
  p(-9, -24, 18, 13, C.shadow);
  p(-12, -21, 5, 12, C.dark);
  p(7, -21, 5, 12, C.dark);
  p(-10, -10, 4, 5, C.shadow);
  p(6, -10, 4, 6, C.shadow);

  // Left leg
  p(-8, -13, 7, 8, C.outline);
  p(-7, -12, 5, 6, C.armor);
  p(-7, -12, 2, 4, C.light);
  p(-9, -7, 5, 5, C.dark);
  p(-10, -3, 5, 2, C.armor);
  p(-11, -1, 3, 2, C.shadow);

  // Right leg
  p(1, -13, 7, 8, C.outline);
  p(2, -12, 5, 6, C.armor);
  p(5, -12, 2, 4, C.light);
  p(4, -7, 5, 5, C.dark);
  p(6, -3, 5, 2, C.armor);
  p(9, -1, 3, 2, C.shadow);

  // Main torso
  p(-9, -27, 18, 15, C.outline);
  p(-8, -26, 16, 12, C.armor);
  p(-6, -25, 12, 10, C.purple);
  p(-5, -23, 10, 7, C.dark);

  // Chest armor edges
  p(-8, -25, 3, 7, C.light);
  p(5, -25, 3, 7, C.light);
  p(-6, -18, 4, 3, C.silver);
  p(2, -18, 4, 3, C.silver);

  // Glowing chest core
  p(-3, -24, 6, 6, C.outline);
  p(-2, -23, 4, 4, C.cyan);
  p(-1, -22, 2, 2, C.glow);

  // Waist armor
  p(-6, -15, 12, 4, C.dark);
  p(-3, -15, 6, 2, C.light);

  // Left shoulder armor
  p(-15, -28, 8, 8, C.outline);
  p(-14, -27, 7, 6, C.purple);
  p(-16, -29, 5, 3, C.armor);
  p(-14, -27, 5, 2, C.light);
  p(-15, -23, 4, 3, C.dark);

  // Left arm
  p(-17, -21, 6, 8, C.outline);
  p(-16, -20, 4, 6, C.armor);
  p(-16, -20, 2, 4, C.light);

  // Left claw
  p(-18, -14, 7, 5, C.dark);
  p(-18, -11, 2, 4, C.silver);
  p(-15, -10, 2, 4, C.silver);
  p(-12, -11, 2, 3, C.light);

  // Right shoulder armor
  p(7, -28, 8, 8, C.outline);
  p(7, -27, 7, 6, C.purple);
  p(11, -29, 5, 3, C.armor);
  p(9, -27, 5, 2, C.light);
  p(11, -23, 4, 3, C.dark);

  // Right arm
  p(11, -21, 6, 8, C.outline);
  p(12, -20, 4, 6, C.armor);
  p(14, -20, 2, 4, C.light);

  // Right gauntlet
  p(12, -14, 7, 5, C.outline);
  p(13, -13, 5, 3, C.purple);

  // Glowing blade
  p(17, -13, 4, 3, C.dark);
  p(20, -14, 3, 3, C.blade);
  p(23, -16, 3, 3, C.blade);
  p(26, -18, 2, 3, C.blade);
  p(21, -14, 2, 1, C.bladeLight);
  p(24, -16, 2, 1, C.bladeLight);
  p(27, -19, 1, 2, C.bladeLight);

  // Left curved horn
  p(-8, -34, 4, 8, C.outline);
  p(-11, -37, 4, 7, C.outline);
  p(-14, -39, 5, 4, C.outline);
  p(-13, -38, 4, 2, C.light);
  p(-10, -36, 3, 5, C.purple);
  p(-7, -33, 2, 5, C.armor);

  // Right curved horn
  p(4, -34, 4, 8, C.outline);
  p(7, -37, 4, 7, C.outline);
  p(9, -39, 5, 4, C.outline);
  p(9, -38, 4, 2, C.light);
  p(7, -36, 3, 5, C.purple);
  p(5, -33, 2, 5, C.armor);

  // Helmet silhouette
  p(-7, -35, 14, 12, C.outline);
  p(-6, -34, 12, 10, C.armor);
  p(-5, -35, 10, 3, C.light);
  p(-2, -36, 4, 3, C.silver);

  // Face mask
  p(-5, -31, 10, 6, C.shadow);
  p(-4, -27, 8, 3, C.dark);
  p(-1, -30, 2, 5, C.silver);

  // Glowing eyes
  p(-5, -31, 4, 2, C.cyan);
  p(1, -31, 4, 2, C.cyan);
  p(-4, -31, 2, 1, C.glow);
  p(2, -31, 2, 1, C.glow);

  // Helmet cheek plates
  p(-6, -28, 2, 4, C.light);
  p(4, -28, 2, 4, C.light);

  // Phase-based energy particles
  if (b.phase >= 2) {
    const count = b.phase === 3 ? 10 : 5;

    for (let i = 0; i < count; i++) {
      const angle =
        (i / count) * Math.PI * 2 + t * .002;

      const px = Math.round(Math.cos(angle) * 18);
      const py = Math.round(-19 + Math.sin(angle) * 12);

      p(
        px,
        py,
        1,
        2,
        b.phase === 3 ? C.blade : C.cyan
      );
    }
  }

  g.restore();
}

// Compact health bar above the boss
export function drawBossHUD(
  g, b, sx, sy, T, rx, ry, rw, rh
) {
  if (!b || b.maxHp <= 0) return;

  const bossX = sx(b.x);
  const bossY = sy(b.y);

  // Hide HUD when the boss is outside the viewport
  if (
    bossX < rx - T ||
    bossX > rx + rw + T ||
    bossY < ry - T ||
    bossY > ry + rh + T
  ) return;

  const width = Math.min(100, rw - 24);
  const height = 5;

  const x = Math.max(
    rx + width / 2 + 8,
    Math.min(
      rx + rw - width / 2 - 8,
      bossX
    )
  );

  const y = Math.max(
    ry + 44,
    Math.min(
      ry + rh - 24,
      bossY - T * 3.7
    )
  );

  const ratio = Math.max(
    0,
    Math.min(1, b.hp / b.maxHp)
  );

  g.save();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = '#100b17';
  g.lineWidth = 3;

  // Boss name
  g.font = 'bold 9px monospace';
  g.fillStyle = '#e2d5f5';
  g.strokeText('DREAD KING', x, y - 8);
  g.fillText('DREAD KING', x, y - 8);

  // Health bar border
  g.fillStyle = '#151020';
  g.fillRect(
    x - width / 2 - 1,
    y - 1,
    width + 2,
    height + 2
  );

  // Empty health bar
  g.fillStyle = '#482735';
  g.fillRect(
    x - width / 2,
    y,
    width,
    height
  );

  // Current health
  g.fillStyle = '#d74755';
  g.fillRect(
    x - width / 2,
    y,
    width * ratio,
    height
  );

  // Health bar highlight
  g.fillStyle = 'rgba(255,255,255,.2)';
  g.fillRect(
    x - width / 2,
    y,
    width * ratio,
    1
  );

  // Numerical HP
  const hpText =
    `${Math.ceil(b.hp).toLocaleString()} / ` +
    `${b.maxHp.toLocaleString()}`;

  g.font = '9px monospace';
  g.fillStyle = '#ffffff';
  g.strokeText(hpText, x, y + 13);
  g.fillText(hpText, x, y + 13);

  g.restore();
}
