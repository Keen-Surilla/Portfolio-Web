export const spurt = (w, x, y, z, n, power) => {
  for (let i = 0; i < n && w.blood.length < 220; i += 1) {
    const ang = Math.random() * Math.PI * 2;
    const sp = (0.4 + Math.random()) * power;
    w.blood.push({
      x, y, z,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.6,
      vz: 1.5 + Math.random() * power * 1.5,
      r: 0.04 + Math.random() * 0.05,
    });
  }
};