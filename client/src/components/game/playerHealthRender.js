
import { RESPAWN_DELAY } from './playerHealth';

export function drawPlayerHealth(g, w, rx, ry, rw, rh, t) {
  const health = w.health;

  if (!health || w.mapId !== 'boss') return;

  const width = Math.min(120, rw - 20);
  const height = 30;
  const x = rx + 8;
  const y = ry + rh - height - 8;

  const ratio = Math.max(
    0,
    Math.min(1, health.hp / health.maxHp)
  );

  g.save();

  // Compact background
  g.fillStyle = 'rgba(19,14,28,.9)';
  g.fillRect(x, y, width, height);

  g.strokeStyle = '#554254';
  g.lineWidth = 1;
  g.strokeRect(x, y, width, height);

  // HP label
  g.font = 'bold 10px monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';

  g.fillText(
    `HP ${health.hp} / ${health.maxHp}`,
    x + 7,
    y + 10
  );

  // Empty health bar
  const barWidth = width - 14;

  g.fillStyle = '#472831';
  g.fillRect(x + 7, y + 18, barWidth, 6);

  // Health color changes with remaining HP
  g.fillStyle =
    ratio > .5 ? '#58b77b' :
    ratio > .25 ? '#e0ae50' :
    '#e04b55';

  g.fillRect(
    x + 7,
    y + 18,
    barWidth * ratio,
    6
  );

  // Damage flash
  const elapsed = t - health.hitAt;

  if (elapsed >= 0 && elapsed < 220) {
    g.fillStyle =
      `rgba(220,30,40,${.18 * (1 - elapsed / 220)})`;

    g.fillRect(rx, ry, rw, rh);
  }

  g.restore();
}

export function drawDeathOverlay(g, w, rx, ry, rw, rh, t) {
  if (!w.health?.dead) return;

  const elapsed = t - w.health.deathAt;

  const remaining = Math.max(
    0,
    (RESPAWN_DELAY - elapsed) / 1000
  );

  g.save();

  g.fillStyle = 'rgba(10,5,15,.85)';
  g.fillRect(rx, ry, rw, rh);

  g.textAlign = 'center';
  g.textBaseline = 'middle';

  g.font = `bold ${Math.min(28, rw / 10)}px monospace`;
  g.fillStyle = '#ed5360';

  g.fillText(
    'YOU DIED',
    rx + rw / 2,
    ry + rh / 2 - 22
  );

  g.font = '11px monospace';
  g.fillStyle = '#e0cbdc';

  g.fillText(
    'Returning to the Great Hall',
    rx + rw / 2,
    ry + rh / 2 + 8
  );

  g.fillStyle = '#ffffff';

  g.fillText(
    `${remaining.toFixed(1)}s`,
    rx + rw / 2,
    ry + rh / 2 + 28
  );

  g.restore();
}
