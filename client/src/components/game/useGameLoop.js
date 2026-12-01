import {
  tickBoss,
  attackBoss,
  BOSS_ATTACK_RANGE,
} from './boss';
import {
  updateBossEffects,
  resetBossEffects,
  bossHitReaction,
  drawBossEffects,
  drawBossDamageNumbers,
} from './bossEffects';
import { drawBoss, drawBossHUD } from './bossRender';
import { useEffect } from 'react';
import { avatarSvg } from '../avatars';
import {
  makeArt,
  renderWorld,
  drawBanner,
  drawRunLines,
} from '../../utils/gameArt';
import {
  drawBossSkills,
  drawRootedPlayer,
} from './bossSkillRender';

import { isPlayerRooted } from './playerHealth';

import {
  VCOLS, VROWS, WCOLS, WROWS,
  SPEED, SPEED_RUN, JUMP_MS, JUMP_H,
  NEAR, SLAM_CD, CHOKE_CD, FEAST,
  isUlt, FREEZE_MS, SEND_MS, PUNCH_CD, WALL,
} from './constants';

import { clamp, seedOf, ease } from './helpers';

import {
  playStep, playBump, playJump,
  playSlam, playPunch, playChoke,
  playGulp, playBurp, playSizzle,
  playChime, playHoly,
} from './audio';

import { MAPS, portalNear } from './maps';
import { enterPortal, changeRoom } from './portals';

import {
  ensurePlayerHealth,
  checkBossDamage,
  shouldRespawn,
} from './playerHealth';

import {
  drawPlayerHealth,
  drawDeathOverlay,
} from './playerHealthRender';

import { blocked, spawn } from './world';
import { spurt } from './effects';
import { stepMonsters, hitMonster } from './monsters';
import { JAB_N, jabAt, beginFight, fightPose } from './fights';
import { measure, roundRect, wrap } from './canvasUtils';

export default function useGameLoop({
  active,
  compact,
  coarse,
  canvasRef,
  world,
  identity,
  hiddenRef,
  setLayout,
  setMapId,
}) {
  useEffect(() => {
    if (!active) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = world.current;
    const d = w.dim;

    d.compact = compact;
    d.coarse = coarse;

    const images = new Map();

    let artMap = null;
    let art = null;

    const light = document.createElement('canvas');

    let last = performance.now();
    let raf = 0;

    // Canvas resizing
    const resize = () => {
      measure(d);

      canvas.width = Math.round(d.w * dpr);
      canvas.height = Math.round(d.h * dpr);

      canvas.style.width = `${d.w}px`;
      canvas.style.height = `${d.h}px`;

      const rw = VCOLS * d.tile;
      const rh = VROWS * d.tile;

      light.width = Math.max(1, Math.round(rw * dpr));
      light.height = Math.max(1, Math.round(rh * dpr));

      art = null;

      setLayout({
        cx: d.ox + rw / 2,
        cy: d.oy + rh / 2,
        top: d.oy,
        right: d.w - (d.ox + rw),
        w: rw,
        h: rh,
      });
    };

    resize();

    window.addEventListener('resize', resize);

    // Avatar image cache
    const imageFor = (id) => {
      let img = images.get(id);

      if (!img) {
        img = new Image();

        img.src =
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            avatarSvg(id, '', '', 128)
          )}`;

        images.set(id, img);
      }

      return img;
    };

    // Main game loop
    const frame = (t) => {
      if (hiddenRef.current) {
        last = t;

        if (w.keys.size) w.keys.clear();

        raf = requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(0.05, (t - last) / 1000);
      const adv = t - last;

      last = t;

      const T = d.tile;
      const k = T / 40;

      const map = MAPS[w.mapId];
      const hall = map.id === 'hall';

      // Player health and respawn
      const health = ensurePlayerHealth(w);

      if (!hall && shouldRespawn(w, t)) {
        changeRoom(w, 'hall', setMapId);

        raf = requestAnimationFrame(frame);
        return;
      }

      // Map-specific collision
      const collision = (x, y) =>
        hall
          ? blocked(x, y)
          : x < 0.6 ||
            x > WCOLS - 0.6 ||
            y < WALL + 0.35 ||
            y > WROWS - 0.6;

      // Rebuild artwork when switching maps
      if (!art || artMap !== map.id) {
        art = makeArt({
          tile: T,
          dpr,
          furniture: map.furniture,
          cols: WCOLS,
          rows: WROWS,
          wallTop: WALL,
        });

        artMap = map.id;
      }

      // Recover invalid player positions
      if (
        w.me &&
        !(Number.isFinite(w.me.x) &&
          Number.isFinite(w.me.y))
      ) {
        w.me = hall ? spawn() : { ...map.spawn };
      }

      const me = w.me;

      const {
        name: myName,
        avatar: myAvatar,
      } = identity.current;

      // Player movement and actions
      if (me && myName && !health.dead) {
        let dx =
          (w.keys.has('right') ? 1 : 0) -
          (w.keys.has('left') ? 1 : 0);

        let dy =
          (w.keys.has('down') ? 1 : 0) -
          (w.keys.has('up') ? 1 : 0);

        const locked =
          w.transitioning ||
          w.slams.some(
            (q) => q.a === w.id || q.v === w.id
          );

      const rooted = isPlayerRooted(w, t);

if (locked || rooted) {
  dx = 0;
  dy = 0;
}

        if (dx && dy) {
          dx *= 0.7071;
          dy *= 0.7071;
        }

        if (dx || dy) {
          w.dir = { x: dx, y: dy };
        }

        const running = w.keys.has('run');
        const speed = running ? SPEED_RUN : SPEED;

        const px = me.x;
        const py = me.y;

        if (dx || dy) {
          const nx = me.x + dx * speed * dt;

          if (!collision(nx, me.y)) {
            me.x = nx;
          }

          const ny = me.y + dy * speed * dt;

          if (!collision(me.x, ny)) {
            me.y = ny;
          }
        }

        const moved = me.x !== px || me.y !== py;

        w.meMoving = moved;

        if (moved) {
          w.stuck = false;
          w.stepTimer += dt;

          if (w.stepTimer > (running ? 0.2 : 0.3)) {
            w.stepTimer = 0;
            playStep(w.audio);
          }
        } else {
          w.stepTimer = 0.2;

          if ((dx || dy) && !w.stuck) {
            w.stuck = true;
            playBump(w.audio);
          }

          if (!dx && !dy) {
            w.stuck = false;
          }
        }

        // Broadcast player position
        if (
          w.channel &&
          w.subscribed &&
          t - w.lastSent > SEND_MS &&
          (
            Math.abs(me.x - (w.sent.x ?? -9)) > 0.01 ||
            Math.abs(me.y - (w.sent.y ?? -9)) > 0.01
          )
        ) {
          w.lastSent = t;

          w.sent = {
            x: me.x,
            y: me.y,
          };

          w.channel.send({
            type: 'broadcast',
            event: 'pos',
            payload: {
              id: w.id,
              x: +(me.x / WCOLS).toFixed(4),
              y: +(me.y / WROWS).toFixed(4),
              r: running && moved ? 1 : 0,
            },
          });
        }

        // Jump
        if (
  w.wantJump &&
  !locked &&
  !rooted &&
  t - w.jumpAt > JUMP_MS
) {
          w.jumpAt = t;

          playJump(w.audio);

          if (w.channel && w.subscribed) {
            w.channel.send({
              type: 'broadcast',
              event: 'jump',
              payload: { id: w.id },
            });
          }
        }

        w.wantJump = false;

        // Portal interaction
        const portal = portalNear(map, me);

        if (
  w.wantSlam &&
  portal &&
  !locked &&
  !rooted
) {
          w.wantSlam = false;

          enterPortal(w, portal, setMapId);

          raf = requestAnimationFrame(frame);
          return;
        }

        // Cooperative boss combat
if (!hall && !portal && !locked) {
  if (w.wantChoke) {
    if (attackBoss(w, 'ultimate', t)) {
      playChoke(w.audio);

      w.shakeUntil = t + 350;
      w.shakeAmp = 7;
    }
  } else if (w.wantSlam) {
    if (attackBoss(w, 'normal', t)) {
      playPunch(w.audio);

      w.shakeUntil = t + 120;
      w.shakeAmp = 2;
    }
  }

  w.wantSlam = false;
  w.wantChoke = false;
}

        // Combat targeting
        w.target = null;
        w.monTarget = null;

        const slamReady =
          t - w.lastSlam > SLAM_CD;

        const chokeReady =
          t - w.lastChoke > CHOKE_CD;

        let best = NEAR;

        // PvP is restricted to the Great Hall
        if (
          hall &&
          !portal &&
          !locked &&
          (slamReady || chokeReady)
        ) {
          w.others.forEach((p, id) => {
            if (
              w.slams.some(
                (q) => q.a === id || q.v === id
              )
            ) return;

            if (
              w.safe &&
              (w.safe.get(id) || 0) > t
            ) return;

            const dd = Math.hypot(
              p.x * WCOLS - me.x,
              p.y * WROWS - me.y
            );

            if (dd < best) {
              best = dd;
              w.target = id;
            }
          });
        }

        // Find nearby monsters
        let bestM = NEAR;

        if (hall && !portal && !locked) {
          w.mons.forEach((m) => {
            if (m.dieAt !== null) return;

            const dd = Math.hypot(
              m.x - me.x,
              m.y - me.y
            );

            if (dd < bestM) {
              bestM = dd;
              w.monTarget = m;
            }
          });
        }

        // Attack monster
        if (
          w.wantSlam &&
          w.monTarget &&
          (!w.target || bestM < best) &&
          t - w.lastPunch > PUNCH_CD
        ) {
          hitMonster(w, w.monTarget, t);
          w.wantSlam = false;
        }

        // Player combat and ultimates
        const useChoke =
          w.wantChoke && chokeReady;

        if (
          (useChoke ||
            (w.wantSlam && slamReady)) &&
          w.target
        ) {
          const p = w.others.get(w.target);

          const vx = p.x * WCOLS;
          const vy = p.y * WROWS;

          const kind = useChoke
            ? Math.random() < FEAST.chance
              ? 'feast'
              : 'choke'
            : Math.random() < 0.5
              ? 'slam'
              : 'jab';

          beginFight(
            w,
            kind,
            w.id,
            w.target,
            me.x,
            me.y,
            vx,
            vy,
            t
          );

          w.lastSlam = t;

          if (useChoke) {
            w.lastChoke = t;
          }

          if (w.channel && w.subscribed) {
            w.channel.send({
              type: 'broadcast',
              event: 'fight',
              payload: {
                id: w.id,
                v: w.target,
                k: kind,
                ax: +me.x.toFixed(3),
                ay: +me.y.toFixed(3),
                vx: +vx.toFixed(3),
                vy: +vy.toFixed(3),
              },
            });
          }

          w.target = null;
        }

        w.wantSlam = false;
        w.wantChoke = false;
      } else {
        // Disable actions while dead
        w.target = null;
        w.monTarget = null;
        w.meMoving = false;

        w.wantSlam = false;
        w.wantChoke = false;
        w.wantJump = false;

        if (health.dead) {
          w.keys.clear();
        }
      }

     
// Frame-rate-independent remote player interpolation.
const follow = 1 - Math.exp(-14 * dt);

w.others.forEach((p) => {
  const dx = (p.tx - p.x) * WCOLS;
  const dy = (p.ty - p.y) * WROWS;

  const distance = Math.hypot(dx, dy);

  if (distance < .015) {
    p.x = p.tx;
    p.y = p.ty;
  } else {
    p.x += (p.tx - p.x) * follow;
    p.y += (p.ty - p.y) * follow;
  }
});


      // Map-specific enemies and damage
   if (hall) {
  stepMonsters(w, dt, t);
  resetBossEffects(w);
} else {
  tickBoss(w, dt, t);
  checkBossDamage(w, t);
  updateBossEffects(w, dt, t);
}

      // Resolve combat positions
      const settle = (id, x, y) => {
        if (id === w.id) {
          if (w.me) {
            w.me.x = x;
            w.me.y = y;
          }

          w.sent = {
            x: null,
            y: null,
          };
        } else {
          const p = w.others.get(id);

          if (p) {
            p.x = x / WCOLS;
            p.tx = p.x;
            p.y = y / WROWS;
            p.ty = p.y;
          }
        }
      };

      // Existing combat animations
      w.slams = w.slams.filter((q) => {
        const here = (id) =>
          id === w.id || w.others.has(id);

        if (!here(q.a) || !here(q.v)) {
          return false;
        }

        if (isUlt(q) && t < q.holdUntil) {
          q.start += adv;
        }

        const tt = (t - q.start) / 1000;

        if (q.kind === 'slam') {
          if (!q.hit && tt >= 1.1) {
            q.hit = true;

            w.fx.push({
              x: q.fx,
              y: q.fy,
              at: t,
              kind: 'slam',
            });

            w.shakeUntil = t + 350;
            w.shakeAmp = 7;

            playSlam(w.audio);
          }
        } else if (q.kind === 'choke') {
          if (!q.banner && tt >= 0) {
            q.banner = true;
            q.holdUntil = t + FREEZE_MS;

            const nameOf = (id) =>
              (
                id === w.id
                  ? identity.current.name
                  : (w.others.get(id) || {}).name
              ) || 'guest';

            w.banner = {
              at: t,
              title: 'CHOKE!',
              sub: `${nameOf(q.a)} chokes ${nameOf(q.v)}`,
            };

            playChoke(w.audio);
          }

          while (
            q.spurts < 8 &&
            tt >= 0.9 + 0.2 * q.spurts
          ) {
            const pv = fightPose(q, q.v, tt);

            spurt(
              w,
              pv.mx,
              pv.my,
              pv.z + 0.7,
              7,
              1.6
            );

            w.shakeUntil = t + 160;
            w.shakeAmp = 2.5;

            q.spurts += 1;
          }

          if (!q.hit && tt >= 2.65) {
            q.hit = true;

            w.fx.push({
              x: q.fx,
              y: q.fy,
              at: t,
              kind: 'slam',
            });

            spurt(w, q.fx, q.fy, 0.3, 26, 2.6);

            w.shakeUntil = t + 350;
            w.shakeAmp = 9;

            playSlam(w.audio);
          }
        } else if (q.kind === 'feast') {
          const F = FEAST;

          if (!q.banner && tt >= 0) {
            q.banner = true;
            q.holdUntil = t + FREEZE_MS;

            const nameOf = (id) =>
              (
                id === w.id
                  ? identity.current.name
                  : (w.others.get(id) || {}).name
              ) || 'guest';

            w.banner = {
              at: t,
              title: 'GLUTTON’S ABSOLUTION!',
              sub: `${nameOf(q.a)} devours ${nameOf(q.v)}`,
            };

            playChoke(w.audio);
          }

          const ev = q.ev;

          if (!ev.grab && tt >= F.suck[0]) {
            ev.grab = true;
            w.shakeUntil = t + 200;
            w.shakeAmp = 4;
            playGulp(w.audio);
          }

          if (!ev.swallow && tt >= F.suck[1]) {
            ev.swallow = true;
            w.shakeUntil = t + 300;
            w.shakeAmp = 7;
            playGulp(w.audio);
          }

          while (
            q.chews < 4 &&
            tt >= F.suck[1] + 0.15 + 0.17 * q.chews
          ) {
            q.chews += 1;
            w.shakeUntil = t + 140;
            w.shakeAmp = 3;
            playBump(w.audio);
          }

          if (!ev.burp && tt >= 2.8) {
            ev.burp = true;
            w.shakeUntil = t + 250;
            w.shakeAmp = 5;
            playBurp(w.audio);
          }

          if (!ev.spit && tt >= F.spitAt) {
            ev.spit = true;
            w.shakeUntil = t + 300;
            w.shakeAmp = 7;
            playSlam(w.audio);
          }

          if (!ev.land && tt >= F.landAt) {
            ev.land = true;

            w.fx.push({
              x: q.fx,
              y: q.fy,
              at: t,
              kind: 'slam',
            });

            w.shakeUntil = t + 350;
            w.shakeAmp = 8;

            playSizzle(w.audio);
          }

          if (!ev.soul && tt >= F.soulFrom) {
            ev.soul = true;
            playChime(w.audio);
          }

          if (!ev.revive && tt >= F.reviveFrom) {
            ev.revive = true;
            w.shakeUntil = t + 250;
            w.shakeAmp = 3;
            playHoly(w.audio);
          }
        } else {
          while (
            q.hits < JAB_N &&
            tt >= jabAt(q.hits)
          ) {
            const pv = fightPose(q, q.v, tt);
            const finisher = q.hits === JAB_N - 1;

            w.fx.push({
              x: pv.mx,
              y: pv.my,
              at: t,
              kind: finisher ? 'ko' : 'hit',
            });

            w.shakeUntil =
              t + (finisher ? 350 : 160);

            w.shakeAmp = finisher ? 7 : 3;

            if (finisher) {
              playSlam(w.audio);
            } else {
              playPunch(w.audio);
            }

            q.hits += 1;
          }
        }

        if (tt < q.dur / 1000) {
          return true;
        }

        if (q.kind === 'feast') {
          if (!w.safe) {
            w.safe = new Map();
          }

          w.safe.set(q.v, t + FEAST.invuln);
        }

        settle(q.a, q.px, q.py);
        settle(q.v, q.fx, q.fy);

        return false;
      });

      // Remove expired effects
      w.fx = w.fx.filter(
        (f) => t - f.at < 1000
      );

      // Blood particles
      w.blood = w.blood.filter((b) => {
        b.vz -= 9 * dt;

        b.z += b.vz * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.z > 0) return true;

        if (w.stains.length < 140) {
          w.stains.push({
            x: b.x,
            y: b.y,
            r: b.r * (0.7 + Math.random() * 0.9),
            at: t,
          });
        }

        return false;
      });

      w.stains = w.stains.filter(
        (s) => t - s.at < 9000
      );

      // Sprint effects
      const sprinting =
        !!(me && myName) &&
        !!w.meMoving &&
        w.keys.has('run');

      w.runAmt +=
        ((sprinting ? 1 : 0) - w.runAmt) *
        Math.min(1, dt * 8);

      // Camera
      const tcx = me
        ? clamp(
            me.x - VCOLS / 2,
            0,
            WCOLS - VCOLS
          )
        : (WCOLS - VCOLS) / 2;

      const tcy = me
        ? clamp(
            me.y - VROWS / 2,
            0,
            WROWS - VROWS
          )
        : (WROWS - VROWS) / 2;

      const cam = w.cam;

      if (!cam.init) {
        cam.x = tcx;
        cam.y = tcy;
        cam.init = true;
      }

      const ck = Math.min(1, dt * 8);

      cam.x += (tcx - cam.x) * ck;
      cam.y += (tcy - cam.y) * ck;

      // Canvas rendering
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, d.w, d.h);

      const rx = d.ox;
      const ry = d.oy;
      const rw = VCOLS * T;
      const rh = VROWS * T;

      // Camera shake
      const shake = t < w.shakeUntil
        ? ((w.shakeUntil - t) / 350) *
          (w.shakeAmp || 0)
        : 0;

      const view = {
        x: cam.x +
          ((Math.random() - 0.5) * shake * 2) / T,

        y: cam.y +
          ((Math.random() - 0.5) * shake * 2) / T,
      };

      const sx = (x) => rx + (x - view.x) * T;
      const sy = (y) => ry + (y - view.y) * T;

      // Jump height
      const jumpZ = (at) => {
        const u = (t - at) / JUMP_MS;

        return u >= 0 && u < 1
          ? 4 * u * (1 - u) * JUMP_H
          : 0;
      };

      // Build character rendering data
      const mkPerson = (
        id,
        mx0,
        my0,
        jumpAt,
        extra
      ) => {
        const q = w.slams.find(
          (o) => o.a === id || o.v === id
        );

        const ps = q
          ? fightPose(q, id, (t - q.start) / 1000)
          : null;

        const base = ps || {
          mx: mx0,
          my: my0,
          z: jumpZ(jumpAt),
          rot: 0,
          armsUp: 0,
          stars: false,
        };

        const out = {
          ...extra,
          ...base,
          id,
          seed: seedOf(id),
          x: sx(base.mx),
          y: sy(base.my),
        };

        if (q) {
          const tq = (t - q.start) / 1000;

          if (ps && ps.run) {
            out.dir = {
              x: q.dx,
              y: q.dy,
            };
          }

          if (
            q.kind === 'choke' &&
            tq >= 0.3 &&
            tq < 2.5
          ) {
            if (id === q.a) out.grip = q.v;
            if (id === q.v) out.choked = true;
          }
        }

        return out;
      };

      // Remote characters
      const people = Array.from(
        w.others.entries()
      ).map(([id, p]) => {
        const ddx = (p.tx - p.x) * WCOLS;
        const ddy = (p.ty - p.y) * WROWS;

        if (Math.hypot(ddx, ddy) > 0.03) {
          p.dir = {
            x: ddx,
            y: ddy,
          };
        }

        return mkPerson(
          id,
          p.x * WCOLS,
          p.y * WROWS,
          p.jumpAt || -1e9,
          {
            moving:
              Math.abs(p.tx - p.x) * WCOLS > 0.03 ||
              Math.abs(p.ty - p.y) * WROWS > 0.03,

            run: !!p.run,
            dir: p.dir,
            name: p.name,
            avatar: p.avatar,
            head: imageFor(p.avatar),
            self: false,
          }
        );
      });

      // Local character
      if (me && myName) {
        people.push(
          mkPerson(
            w.id,
            me.x,
            me.y,
            w.jumpAt,
            {
              moving: !!w.meMoving,

              run:
                !!w.meMoving &&
                w.keys.has('run'),

              dir: w.dir,
              name: myName,
              avatar: myAvatar,
              head: imageFor(myAvatar),
              self: true,

              stance: t - w.punchAt < 260,
              facing: w.face,

              jab: t - w.punchAt < 260
                ? Math.sin(
                    (Math.PI * (t - w.punchAt)) / 260
                  )
                : 0,

              jabSide: w.punchSide,
            }
          )
        );
      }

      // Clip world to the game container
      ctx.save();

      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();

      // Ultimate camera effects
      const zq = w.slams.find(isUlt);

      const zp =
        zq && people.find((o) => o.id === zq.v);

      let focus = null;

      ctx.save();

      if (zp) {
        const tz = (t - zq.start) / 1000;

        if (zq.kind === 'feast') {
          const F = FEAST;

          const amt =
            ease(tz / 0.4) *
            (1 - ease((tz - 6.3) / 0.5));

          if (tz < F.reviveFrom) {
            focus = {
              mx: zp.mx,
              my: zp.my,
              z: zp.z,
              amt,
              dark: '0,22,8',
              glow: '120,255,80',
            };
          } else {
            focus = {
              mx: zp.mx,
              my: zp.my,
              z: zp.z,
              amt,
              dark: '30,20,0',
              glow: '255,215,120',
            };
          }
        } else {
          focus = {
            mx: zp.mx,
            my: zp.my,
            z: zp.z,
            amt:
              ease(tz / 0.4) *
              (1 - ease((tz - 2.7) / 0.5)),
          };
        }

        const zf = zq.kind === 'feast'
          ? 0.3 *
            ease((tz - 0.2) / 0.5) *
            (1 - ease((tz - 6.3) / 0.5))
          : 0.3 *
            (
              tz < 2.6
                ? ease((tz - 0.2) / 0.5)
                : 1 - ease((tz - 2.6) / 0.5)
            );

        const zoom = 1 + zf;

        const zx = clamp(zp.x, rx, rx + rw);

        const zy = clamp(
          zp.y - 30 * k,
          ry,
          ry + rh
        );

        ctx.translate(zx, zy);
        ctx.scale(zoom, zoom);
        ctx.translate(-zx, -zy);
      }

      // Monster rendering data
      const monsters = (hall ? w.mons : []).map(
        (m) => ({
          mx: m.x,
          my: m.y,
          face: m.face,
          type: m.type,
          seed: m.seed,
          hp: m.hp,
          maxHp: m.maxHp,

          hurt: Math.max(
            0,
            1 - (t - m.hitAt) / 220
          ),

          dead: m.dieAt === null
            ? 0
            : ease((t - m.dieAt) / 900),

          down: m.dieAt !== null,
          moving: m.moving,
        })
      );

      // Render world
      renderWorld(ctx, art, {
        mapId: map.id,
        rx,
        ry,
        rw,
        rh,
        cam: view,
        vcols: VCOLS,
        vrows: VROWS,
        t,
        light,
        people,
        monsters,
        focus,

        fx: w.fx.map((f) => ({
          x: f.x,
          y: f.y,
          age: (t - f.at) / 1000,
          kind: f.kind,
        })),
      });

      // Render procedural boss
   if (!hall) {
  const reaction = bossHitReaction(w, t);

  ctx.save();

  ctx.translate(
    reaction.recoil * T * .12,
    0
  );

  if (reaction.flash > 0) {
    ctx.filter =
      `brightness(${1 + reaction.flash * 1.8})`;
  }

  drawBoss(ctx, w.boss, sx, sy, T, t);

  ctx.restore();

  drawBossEffects(ctx, w, sx, sy, T);

  drawBossSkills(
  ctx,
  w.boss,
  sx,
  sy,
  T,
  t
);

drawRootedPlayer(
  ctx,
  w,
  sx,
  sy,
  T,
  t
);
}

      // Sprint lines
      const meP = people.find((o) => o.self);

      if (meP && w.runAmt > 0.02) {
        drawRunLines(ctx, {
          rx,
          ry,
          rw,
          rh,
          k,
          t,
          dir: w.dir,
          px: meP.x,
          py: meP.y,
          amt: w.runAmt,
        });
      }

      // Blood stains
      w.stains.forEach((s) => {
        const a = Math.min(
          1,
          (9000 - (t - s.at)) / 2500
        ) * 0.8;

        ctx.globalAlpha = a;
        ctx.fillStyle = '#6e0b15';

        ctx.beginPath();

        ctx.ellipse(
          sx(s.x),
          sy(s.y),
          s.r * T * 1.7,
          s.r * T * 0.9,
          0,
          0,
          Math.PI * 2
        );

        ctx.fill();
      });

      ctx.globalAlpha = 1;

      // Blood droplets
      w.blood.forEach((b) => {
        ctx.fillStyle = '#c4101f';

        ctx.beginPath();

        ctx.arc(
          sx(b.x),
          sy(b.y) - b.z * T * 1.1,
          Math.max(1.5, b.r * T),
          0,
          Math.PI * 2
        );

        ctx.fill();
      });

      ctx.restore();

      // Ultimate banner
      const bn = w.banner;

      if (bn) {
        if (t - bn.at > 2100) {
          w.banner = null;
        } else {
          drawBanner(ctx, {
            rx,
            ry,
            rw,
            rh,
            k,
            age: t - bn.at,
            title: bn.title || 'CHOKE!',
            tag: 'ULTIMATE',
            sub: bn.sub,
          });
        }
      }

      ctx.textBaseline = 'alphabetic';

      ctx.restore();

      // Soft container edges
      const fd = T * 0.8;

      const fade = (
        x0, y0, x1, y1,
        ax, ay, aw, ah
      ) => {
        const g = ctx.createLinearGradient(
          x0, y0, x1, y1
        );

        g.addColorStop(
          0,
          'rgba(0,0,0,0.95)'
        );

        g.addColorStop(
          1,
          'rgba(0,0,0,0)'
        );

        ctx.fillStyle = g;
        ctx.fillRect(ax, ay, aw, ah);
      };

      ctx.globalCompositeOperation =
        'destination-out';

      fade(
        0, ry,
        0, ry + fd,
        rx, ry, rw, fd
      );

      fade(
        0, ry + rh,
        0, ry + rh - fd,
        rx, ry + rh - fd, rw, fd
      );

      fade(
        rx, 0,
        rx + fd, 0,
        rx, ry, fd, rh
      );

      fade(
        rx + rw, 0,
        rx + rw - fd, 0,
        rx + rw - fd, ry, fd, rh
      );

      ctx.globalCompositeOperation =
        'source-over';

      // Chat bubbles
      ctx.font =
        `${Math.round(10 * Math.max(0.9, k))}px ` +
        '"Geist Mono", ui-monospace, monospace';

      people.forEach((p) => {
        const s = w.say.get(p.id);

        if (!s) return;

        const left = s.until - t;

        if (left <= 0) {
          w.say.delete(p.id);
          return;
        }

        if (
          p.x < rx ||
          p.x > rx + rw ||
          p.y < ry ||
          p.y > ry + rh
        ) return;

        const lines = wrap(ctx, s.text, 160, 3);

        const lh = 14;

        const bw = Math.max(
          ...lines.map(
            (l) => ctx.measureText(l).width
          )
        ) + 16;

        const bh = lines.length * lh + 10;

        const bx = clamp(
          p.x - bw / 2,
          rx + 2,
          rx + rw - bw - 2
        );

        const by = Math.max(
          ry + 2,
          p.y - 60 * k - 12 - bh
        );

        ctx.globalAlpha = Math.min(1, left / 500);
        ctx.fillStyle = '#f4e9cc';
        ctx.strokeStyle = '#170f22';
        ctx.lineWidth = 2;

        roundRect(ctx, bx, by, bw, bh, 8);

        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#2b1a22';
        ctx.textAlign = 'left';

        lines.forEach((l, i) => {
          ctx.fillText(
            l,
            bx + 8,
            by + 5 + (i + 1) * lh - 4
          );
        });

        ctx.textAlign = 'center';
        ctx.globalAlpha = 1;
      });

      // Player attack prompt
      if (w.target) {
        const p = people.find(
          (o) => o.id === w.target
        );

        if (
          p &&
          p.x > rx &&
          p.x < rx + rw &&
          p.y > ry &&
          p.y < ry + rh
        ) {
          const label =
            t - w.lastChoke > CHOKE_CD
              ? '[E] ATTACK · [Q] CHOKE'
              : '[E] ATTACK';

          ctx.font =
            `${Math.round(10 * Math.max(0.9, k))}px ` +
            '"Geist Mono", ui-monospace, monospace';

          const pw =
            ctx.measureText(label).width + 16;

          const px = clamp(
            p.x - pw / 2,
            rx + 2,
            rx + rw - pw - 2
          );

          const py = Math.max(
            ry + 2,
            p.y - 82 * k +
              Math.sin(t * 0.006) * 2
          );

          ctx.fillStyle = '#170f22';
          ctx.strokeStyle = '#ffd76a';
          ctx.lineWidth = 1.5;

          roundRect(ctx, px, py, pw, 19, 6);

          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffd76a';
          ctx.textAlign = 'center';

          ctx.fillText(
            label,
            px + pw / 2,
            py + 13
          );
        }
      }

      // Ultimate cooldown
      if (me && myName) {
        const wait =
          CHOKE_CD - (t - w.lastChoke);

        const label = wait <= 0
          ? 'ULT [Q] READY'
          : `ULT ${Math.ceil(wait / 1000)}s`;

        ctx.font =
          `${Math.round(10 * Math.max(0.9, k))}px ` +
          '"Geist Mono", ui-monospace, monospace';

        const lw =
          ctx.measureText(label).width + 14;

        ctx.fillStyle = 'rgba(23,15,34,0.85)';

        ctx.strokeStyle = wait <= 0
          ? '#ff3b4a'
          : '#5a4a6a';

        ctx.lineWidth = 1.5;

        roundRect(
          ctx,
          rx + rw - lw - 8,
          ry + rh - 26,
          lw,
          18,
          6
        );

        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = wait <= 0
          ? '#ff3b4a'
          : '#9a8aaa';

        ctx.textAlign = 'center';

        ctx.fillText(
          label,
          rx + rw - lw / 2 - 8,
          ry + rh - 13
        );
      }

      // Monster prompts and kill counter
      // Great Hall only
      if (hall && me && myName) {
        const m = w.monTarget;

        if (m && !w.target) {
          const mx = sx(m.x);
          const my = sy(m.y);

          if (
            mx > rx &&
            mx < rx + rw &&
            my > ry &&
            my < ry + rh
          ) {
            const label = '[E] HIT';

            ctx.font =
              `${Math.round(10 * Math.max(0.9, k))}px ` +
              '"Geist Mono", ui-monospace, monospace';

            const pw =
              ctx.measureText(label).width + 16;

            const px = clamp(
              mx - pw / 2,
              rx + 2,
              rx + rw - pw - 2
            );

            const py = Math.max(
              ry + 2,
              my - 44 * k +
                Math.sin(t * 0.006) * 2
            );

            ctx.fillStyle = '#170f22';
            ctx.strokeStyle = '#ffd76a';
            ctx.lineWidth = 1.5;

            roundRect(ctx, px, py, pw, 19, 6);

            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#ffd76a';
            ctx.textAlign = 'center';

            ctx.fillText(
              label,
              px + pw / 2,
              py + 13
            );
          }
        }

        const kl = `SLAIN ${w.kills}`;

        ctx.font =
          `${Math.round(10 * Math.max(0.9, k))}px ` +
          '"Geist Mono", ui-monospace, monospace';

        const kw =
          ctx.measureText(kl).width + 14;

        ctx.fillStyle = 'rgba(23,15,34,0.85)';
        ctx.strokeStyle = '#5a4a6a';
        ctx.lineWidth = 1.5;

        roundRect(
          ctx,
          rx + 8,
          ry + rh - 26,
          kw,
          18,
          6
        );

        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#9a8aaa';
        ctx.textAlign = 'center';

        ctx.fillText(
          kl,
          rx + 8 + kw / 2,
          ry + rh - 13
        );
      }

      // Room title
      ctx.save();

      ctx.font =
        `${Math.max(12, Math.round(12 * k))}px monospace`;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#170f22';

      ctx.fillRect(
        rx + rw / 2 - 100,
        ry + 8,
        200,
        24
      );

      ctx.fillStyle = '#ffd76a';

      ctx.fillText(
        map.name,
        rx + rw / 2,
        ry + 25
      );

      // Portal indicator
      const gate = map.portals[0];

      const gx = sx(gate.x);
      const gy = sy(gate.y);

      if (
        gx > rx &&
        gx < rx + rw &&
        gy > ry &&
        gy < ry + rh
      ) {
        ctx.beginPath();

        ctx.ellipse(
          gx,
          gy,
          T * 0.65,
          T * 0.25,
          0,
          0,
          Math.PI * 2
        );

        ctx.strokeStyle = '#ffd76a';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#170f22';

        ctx.fillRect(
          gx - 70,
          Math.max(ry + 34, gy - 32),
          140,
          22
        );

        ctx.fillStyle = '#ffd76a';

        ctx.fillText(
          portalNear(map, w.me)
            ? `${coarse ? 'ACT' : '[E]'} ${gate.label}`
            : gate.label,

          gx,

          Math.max(ry + 34, gy - 32) + 15
        );
      }

      ctx.restore();

      // Boss chamber HUD
      // Boss chamber HUD
if (!hall) {
  drawBossHUD(
    ctx,
    w.boss,
    sx,
    sy,
    T,
    rx,
    ry,
    rw,
    rh
  );

  drawPlayerHealth(
    ctx,
    w,
    rx,
    ry,
    rw,
    rh,
    t
  );

  const boss = w.boss;

  if (boss && me && !health.dead) {
    const distance = Math.hypot(
      me.x - boss.x,
      me.y - boss.y
    );

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (boss.dead) {
      const label = 'VICTORY!';
      const remaining = Math.max(
        0,
        Math.ceil(10 - boss.timer)
      );

      ctx.fillStyle = 'rgba(20,12,28,.75)';

      ctx.fillRect(
        rx,
        ry + rh / 2 - 45,
        rw,
        90
      );

      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = '#ffd76a';

      ctx.fillText(
        label,
        rx + rw / 2,
        ry + rh / 2 - 18
      );

      ctx.font = '11px monospace';
      ctx.fillStyle = '#ffffff';

      ctx.fillText(
        'Dread King defeated',
        rx + rw / 2,
        ry + rh / 2 + 6
      );

      ctx.fillText(
        `Next encounter in ${remaining}s`,
        rx + rw / 2,
        ry + rh / 2 + 24
      );
    } else if (
      distance <= BOSS_ATTACK_RANGE &&
      !portalNear(map, me)
    ) {
      const ready =
        t - w.lastChoke >= CHOKE_CD;

      const label = coarse
        ? ready ? 'HIT / ULT' : 'HIT'
        : ready ? '[E] HIT · [Q] ULT' : '[E] HIT';

      const x = clamp(
        sx(boss.x),
        rx + 65,
        rx + rw - 65
      );

      const y = clamp(
        sy(boss.y) + T * .65,
        ry + 40,
        ry + rh - 48
      );

      ctx.font = 'bold 10px monospace';

      const width =
        ctx.measureText(label).width + 16;

      ctx.fillStyle = '#170f22';
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 1;

      roundRect(
        ctx,
        x - width / 2,
        y - 9,
        width,
        18,
        5
      );

      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd76a';
      ctx.fillText(label, x, y);
    }

    ctx.restore();
  }

  drawBossDamageNumbers(
  ctx,
  w,
  sx,
  sy,
  T,
  rx,
  ry,
  rw,
  rh
);

  drawDeathOverlay(
    ctx,
    w,
    rx,
    ry,
    rw,
    rh,
    t
  );
}

      // Schedule next frame
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    // Cleanup
    return () => {
      cancelAnimationFrame(raf);

      if (w.audio) {
        w.audio.ctx.close();
        w.audio = null;
      }

      window.removeEventListener('resize', resize);

      w.keys.clear();
    };
  }, [
    active,
    compact,
    coarse,
    setMapId,
    canvasRef,
    world,
    identity,
    hiddenRef,
    setLayout,
  ]);
}
