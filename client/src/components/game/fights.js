import { CHOKE_DUR, FEAST } from './constants';
import { ease, lerp } from './helpers';
import { blocked } from './world';

export const JAB_N = 6;                       // a flurry of six jabs
export const jabAt = (k) => 0.372 + 0.18 * k; // when jab number k lands (the last one is the knock-out punch)

// Starts a fight move. `kind` is 'slam' or 'jab' (picked at random by the attacker), or 'choke' (the ultimate, key Q).
// Every player runs the same animation from the same numbers, so everybody sees the same thing.
// The ATTACKER runs up to the victim; the victim stays where they are until they get hit.
export const beginFight = (w, kind, a, v, ax, ay, vx, vy, now) => {
  let dx = vx - ax;
  let dy = vy - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
  // where the attacker stops: right in front of the victim
  let px = len < 0.85 ? ax : vx - dx * 0.85;
  let py = len < 0.85 ? ay : vy - dy * 0.85;
  if (blocked(px, py)) { px = ax; py = ay; }
  // where the victim ends up
  const thrown = kind === 'slam' || kind === 'choke' || kind === 'feast'; // these end with the victim thrown or spat down in front of the attacker
  let fx = thrown ? px + dx * 1.1 : vx + dx * 1.2;
  let fy = thrown ? py + dy * 1.1 : vy + dy * 1.2;
  if (blocked(fx, fy)) { fx = vx; fy = vy; }
  w.slams.push({
    kind, a, v, start: now, dur: kind === 'slam' ? 2600 : kind === 'choke' ? CHOKE_DUR : kind === 'feast' ? FEAST.dur : 3000,
    ax, ay, vx, vy, px, py, fx, fy, dx, dy, sgn: dx >= 0 ? 1 : -1, hit: false, hits: 0, spurts: 0, banner: false, holdUntil: 0, chews: 0, ev: {},
  });
};

export const POSE = { z: 0, rot: 0, armsUp: 0, stars: false, moving: false, run: false };

// Glutton’s Absolution: how far the caster's body is stretched toward the victim (0 = normal, 1 = fully stretched like a snake).
export const feastSnake = (tt, F) => {
  if (tt < 0.15) return 0;
  if (tt < 0.5) return ease((tt - 0.15) / 0.35);                          // the body stretches out toward the victim
  if (tt < 0.8) return 1;                                                  // held there while the victim is swallowed whole
  if (tt < 1.1) return 1 - 0.65 * ease((tt - 0.8) / 0.3);                  // pulls back as the lump slides down
  if (tt < 1.5) return 0.35 - 0.2 * ease((tt - 1.1) / 0.4);
  if (tt < F.bloodTo) return 0.15;                                         // digesting
  if (tt < F.spitAt) return 0.15 + 0.35 * ease((tt - F.bloodTo - 0.2) / 0.3); // leans forward to burp and spit
  if (tt < 3.3) return 0.5;
  return 0.5 * (1 - ease((tt - 3.3) / 0.6));
};
// Where the stretched caster's mouth is, in tiles to the side (x) and as the height (z) that puts somebody's middle in it.
export const snakeMouth = (sn) => {
  const S = 1 + 0.5 * sn; const th = 0.55 * sn; // the same stretch and lean that gameArt.js draws
  return { x: 0.725 * S * Math.sin(th), z: 0.725 * S * Math.cos(th) - 0.525 };
};

// Where somebody in a fight is, how high, how tipped over (tt = seconds since it began).
export const fightPose = (s, id, tt) => {
  const dashing = tt < 0.3;
  const du = ease(tt / 0.3);
  const q = (Math.PI / 2) * s.sgn;

  if (id === s.a) { // the attacker dashes up to the victim, then attacks
    const base = { ...POSE, mx: dashing ? lerp(s.ax, s.px, du) : s.px, my: dashing ? lerp(s.ay, s.py, du) : s.py, moving: dashing, run: dashing, facing: s.sgn };
    if (s.kind === 'slam') { // arms go up to lift, then come down
      const up = tt < 0.95 ? ease((tt - 0.35) / 0.3) : tt < 1.1 ? 1 - ease((tt - 0.95) / 0.15) : 0;
      return { ...base, armsUp: up };
    }
    if (s.kind === 'feast') { // the body stretches like a snake, swallows the victim whole, digests, burps and spits out the skeleton
      const F = FEAST;
      const sn = feastSnake(tt, F);
      let sq = 0;
      if (tt >= 0.85 && tt < F.chewTo) sq = 0.06 * Math.sin(tt * 26);           // a wobble with every gulp as the lump goes down
      else if (tt >= F.chewTo && tt < F.bloodTo) sq = 0.05 * Math.sin(tt * 34);  // the belly jiggles while it digests
      else if (tt >= F.bloodTo && tt < F.spitAt) sq = -0.12 * Math.sin(Math.PI * ((tt - F.bloodTo) / (F.spitAt - F.bloodTo))); // heaving up a burp
      // The swallowed lump: slides from the neck down to the belly, sits there (the skeleton shows through), then rises again for the burp.
      const down = ease((tt - 0.85) / 0.6);
      const rise = ease((tt - F.bloodTo) / 0.5);
      const bulge = down * (1 - rise);
      let belly = 0;
      if (tt >= 0.85 && tt < F.spitAt + 0.1) belly = (0.6 + 0.4 * down) * (1 - 0.4 * rise) * (1 - ease((tt - F.spitAt) / 0.1));
      const digest = ease((tt - F.chewTo) / 0.4) * (1 - ease((tt - F.bloodTo - 0.05) / 0.35)); // green glow and the skeleton inside the belly
      // The big open mouth (0 = closed, 1 = wide open, up to 1.45 = jaws unhinged like a snake's)
      let maw = 0;
      if (tt >= 0.15 && tt < F.suck[1]) maw = 1.45 * ease((tt - 0.15) / 0.25);
      else if (tt >= F.suck[1] && tt < F.suck[1] + 0.15) maw = 1.45 - 1.25 * ease((tt - F.suck[1]) / 0.15); // SNAP shut
      else if (tt >= F.suck[1] + 0.15 && tt < 1.5) maw = 0.2 + 0.12 * Math.abs(Math.sin(tt * 9));          // gulping
      else if (tt >= F.bloodTo && tt < F.spitAt) maw = 0.9 * ease((tt - F.bloodTo) / (F.spitAt - F.bloodTo)); // the burp comes up
      else if (tt >= F.spitAt && tt < F.landAt + 0.15) maw = 1.3;                                             // the skeleton comes out
      else if (tt >= F.landAt + 0.15 && tt < F.landAt + 0.55) maw = 1.3 * (1 - ease((tt - F.landAt - 0.15) / 0.4));
      const spit = tt >= F.spitAt && tt < F.spitAt + 0.8 ? (tt - F.spitAt) / 0.8 : 0; // 0 to 1 while bone shards and acid fly out
      const burp = tt >= 2.8 && tt < 3.25 ? (tt - 2.8) / 0.45 : 0;                   // 0 to 1 while the burp cloud rolls out
      return { ...base, armsUp: 0.6 * sn, sq, snake: sn, bulge, belly, digest, maw, spit, burp };
    }
    if (s.kind === 'choke') { // both arms stay up, holding the victim by the throat until they are thrown down
      const up = tt < 2.5 ? ease((tt - 0.3) / 0.3) : tt < 2.65 ? 1 - ease((tt - 2.5) / 0.15) : 0;
      return { ...base, armsUp: up * 0.9 };
    }
    let jab = 0;
    let side = -1;
    if (tt >= 0.3 && tt < 0.3 + 0.18 * JAB_N) {
      const ph = (tt - 0.3) / 0.18;
      const k = Math.floor(ph);
      jab = Math.sin(Math.PI * Math.min(1, (ph - k) * 1.25));
      side = k % 2 ? 1 : -1;
    }
    return { ...base, stance: tt >= 0.2 && tt < 1.8, jab, jabSide: side };
  }

  // the victim
  if (s.kind === 'slam') {
    const H = 1.1;
    if (tt < 0.3) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < 0.95) { // grabbed, lifted overhead and turned sideways
      const u = ease((tt - 0.3) / 0.65);
      return { ...POSE, mx: lerp(s.vx, s.px, u), my: lerp(s.vy, s.py + 0.02, u), z: H * u, rot: q * u + Math.sin(tt * 24) * 0.06 * u, armsUp: 0.6 * u };
    }
    if (tt < 1.1) { // thrown down in front of the attacker
      const u = (tt - 0.95) / 0.15;
      const u2 = u * u;
      return { ...POSE, mx: lerp(s.px, s.fx, u2), my: lerp(s.py + 0.02, s.fy, u2), z: H * (1 - u2), rot: q, armsUp: 0.6 * (1 - u) };
    }
    if (tt < 2.15) { // lying there, dizzy
      const b = tt - 1.1;
      return { ...POSE, mx: s.fx, my: s.fy, z: b < 0.25 ? 0.18 * Math.sin((Math.PI * b) / 0.25) : 0, rot: q, stars: tt > 1.3 };
    }
    const u = ease((tt - 2.15) / 0.4); // getting back up
    return { ...POSE, mx: s.fx, my: s.fy, rot: q * (1 - u) };
  }

  if (s.kind === 'feast') {
    const F = FEAST;
    const mx = s.px + s.dx * 0.35; // the caster's mouth
    const my = s.py + s.dy * 0.35;
    if (tt < F.suck[0]) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < F.suck[1]) { // phase 1: pulled head first into the stretched, wide-open mouth and swallowed whole
      const u = ease((tt - F.suck[0]) / (F.suck[1] - F.suck[0]));
      const m = snakeMouth(feastSnake(tt, F));
      // Shrinks around their middle and is drawn in front of the caster's throat but behind the teeth (eaten = who is eating them).
      return { ...POSE, mx: lerp(s.vx, s.px + s.sgn * m.x, u), my: lerp(s.vy, s.py, u), z: m.z * u, armsUp: 0.7, rot: -q * 0.8 * u, scale: 1 - 0.65 * u, cp: 1, eaten: s.a };
    }
    if (tt < F.spitAt) return { ...POSE, mx, my, hide: 1 }; // phases 1 and 2: inside the caster, not drawn
    if (tt < F.landAt) { // phase 3: spat out as acid-coated bones
      const u = (tt - F.spitAt) / (F.landAt - F.spitAt);
      const m0 = snakeMouth(feastSnake(F.spitAt, F));
      return { ...POSE, mx: lerp(s.px + s.sgn * m0.x, s.fx, ease(u)), my: lerp(s.py, s.fy, ease(u)), z: m0.z * (1 - u) + 0.55 * Math.sin(Math.PI * u), rot: q * ease(u), bones: 1, acid: ease(u), scale: 0.45 + 0.55 * ease(u), cp: 1 }; // out of the mouth and over to the floor
    }
    if (tt < F.reviveFrom) { // phase 4: the bones lie there steaming while the soul rises
      return { ...POSE, mx: s.fx, my: s.fy, rot: q, bones: 1, acid: 1, soul: tt >= F.soulFrom ? Math.max(0.001, (tt - F.soulFrom) / (F.reviveFrom - F.soulFrom)) : 0 };
    }
    // phase 5: golden light, the bones dissolve, they are lifted, stand up and are lowered gently
    const dis = ease((tt - F.reviveFrom - 0.2) / 0.8);
    const lifted = ease((tt - 5.4) / 0.5) * (1 - ease((tt - 6.2) / 0.55));
    const stand = ease((tt - 5.4) / 0.6);
    const beam = ease((tt - F.reviveFrom) / 0.3) * (1 - ease((tt - 6.4) / 0.4));
    return { ...POSE, mx: s.fx, my: s.fy, z: 0.65 * lifted, rot: q * (1 - stand), bones: 1 - dis, acid: 1 - dis, pillar: Math.max(0.001, beam) };
  }

  if (s.kind === 'choke') {
    const H = 1.0;
    const hx = s.px + s.dx * 0.55; // where they are held: right in front of the attacker's hands
    const hy = s.py + s.dy * 0.55;
    if (tt < 0.3) return { ...POSE, mx: s.vx, my: s.vy };
    if (tt < 0.75) { // grabbed by the throat and lifted
      const u = ease((tt - 0.3) / 0.45);
      return { ...POSE, mx: lerp(s.vx, hx, u), my: lerp(s.vy, hy, u), z: H * u, armsUp: 0.5 * u };
    }
    if (tt < 2.5) { // held in the air, kicking and shaking
      const sh = Math.sin(tt * 30);
      return { ...POSE, mx: hx + s.dy * sh * 0.02, my: hy - s.dx * sh * 0.02, z: H + Math.sin(tt * 18) * 0.04, rot: sh * 0.12, armsUp: 0.45 + 0.35 * Math.abs(Math.sin(tt * 22)) };
    }
    if (tt < 2.65) { // thrown down
      const u = (tt - 2.5) / 0.15;
      const u2 = u * u;
      return { ...POSE, mx: lerp(hx, s.fx, u2), my: lerp(hy, s.fy, u2), z: H * (1 - u2), rot: q * u2, armsUp: 0.5 * (1 - u) };
    }
    if (tt < 3.7) { // lying there, dizzy
      return { ...POSE, mx: s.fx, my: s.fy, rot: q, stars: tt > 2.85 };
    }
    const u = ease((tt - 3.7) / 0.4); // getting back up
    return { ...POSE, mx: s.fx, my: s.fy, rot: q * (1 - u) };
  }

  // jab flurry: every hit shoves the victim back a little; the last one sends them flying
  const last = jabAt(JAB_N - 1);
  if (tt < last) {
    const n = tt < jabAt(0) ? 0 : Math.min(JAB_N - 1, Math.floor((tt - jabAt(0)) / 0.18) + 1);
    const pulse = n > 0 ? Math.max(0, 1 - (tt - jabAt(n - 1)) / 0.12) : 0;
    const push = 0.05 * n + 0.12 * pulse;
    return { ...POSE, mx: s.vx + s.dx * push, my: s.vy + s.dy * push, rot: s.sgn * 0.16 * pulse };
  }
  const sx0 = s.vx + s.dx * 0.25;
  const sy0 = s.vy + s.dy * 0.25;
  if (tt < last + 0.45) { // knocked off their feet
    const u = (tt - last) / 0.45;
    return { ...POSE, mx: lerp(sx0, s.fx, ease(u)), my: lerp(sy0, s.fy, ease(u)), z: 0.5 * Math.sin(Math.PI * u), rot: q * ease(u) };
  }
  if (tt < 2.6) { // lying there, dizzy
    const b = tt - last - 0.45;
    return { ...POSE, mx: s.fx, my: s.fy, z: b < 0.2 ? 0.1 * Math.sin((Math.PI * b) / 0.2) : 0, rot: q, stars: tt > last + 0.65 };
  }
  const u = ease((tt - 2.6) / 0.4); // getting back up
  return { ...POSE, mx: s.fx, my: s.fy, rot: q * (1 - u) };
};