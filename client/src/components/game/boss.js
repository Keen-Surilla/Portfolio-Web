export const makeBoss = (playerCount = 1) => ({
  x: 18, y: 5, hp: 600 + 400 * playerCount, maxHp: 600 + 400 * playerCount,
  phase: 1, state: 'chase', timer: 0, target: null, dead: false,
});

export function updateBoss(b, players, dt) {
  if (b.dead || !players.length) return b;
  const pct = b.hp / b.maxHp;
  b.phase = pct > 0.66 ? 1 : pct > 0.33 ? 2 : 3;

  // nearest target
  b.target = players.reduce((a, p) =>
    Math.hypot(p.x - b.x, p.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? p : a);

  b.timer += dt;
  if (b.state === 'chase') {
    const dx = b.target.x - b.x, dy = b.target.y - b.y, d = Math.hypot(dx, dy) || 1;
    const speed = 1.25 + b.phase * 0.375;
    const step = Math.min(d, speed * dt);
    b.x += (dx / d) * step; b.y += (dy / d) * step;
    if (b.timer > 3) { b.state = 'telegraph'; b.timer = 0; b.slamX = b.target.x; b.slamY = b.target.y; }
  } else if (b.state === 'telegraph' && b.timer > 1) {   // red circle shows for 1s
    b.state = 'slam'; b.timer = 0;                       // damage applied by each client below
  } else if (b.state === 'slam' && b.timer > 0.25) {
    b.state = 'chase'; b.timer = 0;
  }
  return b;
}