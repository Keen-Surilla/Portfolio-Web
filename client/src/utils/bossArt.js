
 // Decorative arena art. All coordinates are in tiles.
export function drawBossArena(g, {
  sx, sy, T, cols, rows, wallTop,
  cam, vcols, vrows, t, lights
}) {
  g.save();
  g.translate(sx(0), sy(0));
  g.scale(T, T);

  const rect = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };

  const line = (pts, c, w) => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();

    pts.forEach(([x, y], i) =>
      i ? g.lineTo(x, y) : g.moveTo(x, y)
    );

    g.stroke();
  };

  // Dungeon floor
  for (
    let y = Math.max(wallTop, Math.floor(cam.y));
    y < Math.min(rows, Math.ceil(cam.y + vrows));
    y++
  ) {
    for (
      let x = Math.max(0, Math.floor(cam.x));
      x < Math.min(cols, Math.ceil(cam.x + vcols));
      x++
    ) {
      const n = (x * 73 + y * 137) % 11;

      rect(x, y, 1, 1, '#21191d');

      rect(
        x + .035, y + .035, .93, .93,
        ['#423338', '#392d32', '#48373b'][n % 3]
      );

      rect(x + .06, y + .06, .88, .045, '#59434a');

      // Cracked stone tiles
      if (n < 3) {
        line([
          [x + .2, y],
          [x + .42, y + .37],
          [x + .34, y + .58],
          [x + .8, y + 1]
        ], '#24191e', .035);
      }
    }
  }

  // Northern dungeon wall
  rect(0, 0, cols, wallTop, '#24191e');

  for (let y = 0; y < wallTop; y += .5) {
    for (let x = -1; x < cols; x += 1.2) {
      const xx = x + (Math.round(y * 2) % 2) * .6;

      rect(xx + .025, y + .025, 1.15, .45, '#483238');
      rect(xx + .05, y + .05, 1.1, .035, '#65434a');
    }
  }

  const cx = cols / 2;

  // ==========================================
  // THRONE
  // Raised platform and improved visibility
  // ==========================================

  // Platform
  rect(cx - 1.9, 2.65, 3.8, .65, '#25191d');
  rect(cx - 1.75, 2.65, 3.5, .12, '#987464');

  // Backrest
  rect(cx - 1.55, 1.05, 3.1, 1.8, '#21151b');
  rect(cx - 1.25, .85, 2.5, 1.9, '#947565');

  // Red upholstery
  rect(cx - .95, 1.02, 1.9, 1.55, '#76232f');
  rect(cx - .75, 1.15, 1.5, 1.25, '#ad4148');

  // Golden crown
  rect(cx - .85, .72, 1.7, .25, '#b99468');

  // Armrests
  rect(cx - 1.45, 1.95, .48, .85, '#b08b70');
  rect(cx + .97, 1.95, .48, .85, '#b08b70');

  // Seat cushion
  rect(cx - .96, 2.35, 1.92, .42, '#b13e46');

  // Front platform trim
  rect(cx - 1.5, 2.78, 3, .18, '#b99478');

  // ==========================================
  // COMBAT ARENA
  // ==========================================

  g.strokeStyle = '#755044';
  g.lineWidth = .075;
  g.beginPath();
  g.arc(cx, rows / 2, 4.5, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = '#53393a';
  g.beginPath();
  g.arc(cx, rows / 2, 4.1, 0, Math.PI * 2);
  g.stroke();

  // ==========================================
  // ANIMATED LAVA CHANNELS
  // ==========================================

  for (const x of [.32, cols - .58]) {
    rect(x, wallTop, .26, rows - wallTop, '#a92d19');

    for (let y = wallTop; y < rows; y += .55) {
      const p = .5 + .5 * Math.sin(t * .004 + y * 3 + x);

      rect(
        x + .035,
        y,
        .16,
        .2 + p * .22,
        p > .5 ? '#ffb13c' : '#ef5922'
      );
    }
  }

  // ==========================================
  // EXIT PORTAL
  // ==========================================

  const py = rows - 1;

  g.fillStyle = '#291a25';
  g.beginPath();
  g.ellipse(cx, py, .85, .46, 0, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#f0a45b';
  g.lineWidth = .07;
  g.stroke();

  // Animated portal particles
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + t * .001;

    rect(
      cx + Math.cos(a) * .7 - .04,
      py + Math.sin(a) * .35 - .04,
      .08,
      .08,
      '#ffe0a0'
    );
  }

  g.restore();

  // ==========================================
  // ENVIRONMENTAL LIGHTING
  // ==========================================

  // Lava lighting
  for (const x of [.5, cols - .5]) {
    for (let y = 4; y < rows; y += 5) {
      lights.push({
        x: sx(x),
        y: sy(y),
        r: 3.8,
        a: .8,
        c: '255,65,20',
        warm: .32,
        i: y + x
      });
    }
  }

  // Dedicated throne lighting
  lights.push({
    x: sx(cx),
    y: sy(2),
    r: 4.5,
    a: .95,
    c: '255,155,95',
    warm: .22,
    i: 98
  });

  // Exit portal lighting
  lights.push({
    x: sx(cx),
    y: sy(py),
    r: 2.5,
    a: .85,
    c: '255,150,65',
    warm: .25,
    i: 99
  });
}
