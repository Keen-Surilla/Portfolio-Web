import { drawBossSword } from './bossSkillRender';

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

  // Fade the boss after defeat
if (b.dead) {
  g.globalAlpha = Math.max(
    0,
    1 - b.timer / 1.5
  );
}

  // Attack warning and slam area
if (
  (b.skill === 'slam' || !b.skill) &&
  (b.state === 'telegraph' || b.state === 'slam')
) {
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

const pixel = T / 10;

const walking =
  !b.dead &&
  b.state === 'chase' &&
  b.moving === true;

const stride = walking
  ? Math.sin(t * .009)
  : 0;

const bob = walking
  ? -Math.abs(stride) * T * .045
  : 0;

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


// Animated armored legs
const drawLeg = (side, step) => {
  const hipX = side === -1 ? -5 : 5;

  const swing = step * 2.8;

  const lift = Math.max(
    0,
    step
  ) * 2.5;

  g.save();

  g.translate(hipX, -13);
  g.rotate(swing * .075);

  // Upper leg
  p(-3, 0, 7, 8, C.outline);
  p(-2, 1, 5, 6, C.armor);
  p(-2, 1, 2, 4, C.light);

  // Knee joint
  p(-2, 6, 5, 3, C.dark);
  p(-1, 6, 3, 2, C.silver);

  // Lower leg and armored boot
  g.translate(
    Math.round(swing * .5),
    7 - Math.round(lift)
  );

  p(-3, 0, 6, 6, C.outline);
  p(-2, 0, 4, 4, C.dark);
  p(-2, 1, 2, 3, C.armor);

  // Foot
  p(-4, 4, 8, 3, C.outline);
  p(-3, 4, 6, 2, C.armor);
  p(-3, 4, 3, 1, C.light);

  g.restore();
};

// Alternating steps
drawLeg(-1, stride);
drawLeg(1, -stride);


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

  
// Animated left arm and claw
g.save();

g.translate(-14, -23);

g.rotate(
  walking ? -stride * .16 : 0
);

// Upper arm
p(-3, 2, 6, 8, C.outline);
p(-2, 3, 4, 6, C.armor);
p(-2, 3, 2, 4, C.light);

// Claw
p(-4, 9, 7, 5, C.dark);
p(-4, 12, 2, 4, C.silver);
p(-1, 13, 2, 4, C.silver);
p(2, 12, 2, 3, C.light);

g.restore();


// Animated right arm and sword
drawBossSword(g, b, C);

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
if (!b || b.dead || b.maxHp <= 0) return;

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
