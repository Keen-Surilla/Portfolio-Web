import { receiveGrapple, grappleBusy, grappleAir, clearGrapple } from './grapple';
import {
  bossHost,
  receiveBoss,
  receiveBossAttack,
} from './boss';
import { useEffect } from 'react';
import { chatClient } from '../../utils/communitySupabase';
import { WCOLS, WROWS, JUMP_MS, CHOKE_CD, BUBBLE_MS } from './constants';
import { clamp, num, safeName, safeAvatar, safeText } from './helpers';
import { MAPS, portalNear } from './maps';
import { changeRoom } from './portals';
import { beginFight } from './fights';

export default function useGameNetwork({ active, world, identity, setOnline, mapId, setMapId }) {
  // Live connection: who is here (presence), where they are and what they say (broadcast). Nothing is saved.
  useEffect(() => {
    if (!chatClient || !active) return undefined;
    const w = world.current;
    const channel = chatClient.channel(`community-world-${mapId}`, {
      config: { broadcast: { self: false }, presence: { key: w.id } },
    });
    w.channel = channel;
    const current = () => w.channel === channel && w.mapId === mapId;
    setOnline(0);
    w.bossReady = false;
    let readyTimer;
    let positionTimer;

    w.track = () => {
      const { name: n, avatar: a } = identity.current;
      if (w.subscribed && n && w.me) {
        channel.track({ name: n, avatar: a, x: w.me.x / WCOLS, y: w.me.y / WROWS });
      }
    };


const sendPosition = () => {
  if (
    !current() ||
    !w.subscribed ||
    !w.me ||
    !identity.current.name
  ) return;

  channel.send({
    type: 'broadcast',
    event: 'pos',
    payload: {
      id: w.id,
      x: +(w.me.x / WCOLS).toFixed(4),
      y: +(w.me.y / WROWS).toFixed(4),
      r: w.meMoving && w.keys.has('run') ? 1 : 0,
      air: grappleAir(w),
      vx: w.netVx || 0, vy: w.netVy || 0,
    },
  });
};

// Existing players respond when someone joins.
channel.on(
  'broadcast',
  { event: 'position-request' },
  ({ payload }) => {
    if (!current() || payload?.id === w.id) return;

    sendPosition();
  }
);


    channel.on('broadcast', { event: 'boss-state' }, ({ payload }) => {
      if (current() && mapId === 'boss') receiveBoss(w, payload);
    });
    channel.on(
  'broadcast',
  { event: 'boss-attack' },
  ({ payload }) => {
    if (!current() || mapId !== 'boss') return;

    receiveBossAttack(
      w,
      payload,
      performance.now()
    );
  }
);
    channel.on('broadcast', { event: 'boss-request' }, () => {
      if (current() && mapId === 'boss' && bossHost(w) === w.id && w.boss) channel.send({type:'broadcast',event:'boss-state',payload:{id:w.id,boss:{...w.boss}}});
    });
    channel.on('broadcast', { event: 'pos' }, ({ payload }) => {
      if (!current()) return;
      if (!payload || payload.id === w.id) return;
      const p = w.others.get(payload.id);
      if (!p) return; // wait until we know who they are
      p.tx = clamp(num(payload.x, p.tx), 0, 1);
      p.ty = clamp(num(payload.y, p.ty), 0, 1);
      p.run = payload.r === 1;
      p.posAt = performance.now();
      p.vx = clamp(num(payload.vx,0),-9,9);
      p.vy = clamp(num(payload.vy,0),-9,9);
      p.grappleAir = payload.air && Number.isFinite(payload.air.z) ? { z: clamp(payload.air.z, 0, 3), age: clamp(num(payload.air.age, 0), 0, 5), rest: clamp(num(payload.air.rest, 0), 0, 1), vz: clamp(num(payload.air.vz,0),-18,5) } : null;
    });

    channel.on('broadcast', { event: 'grapple' }, ({ payload }) => { if (current()) receiveGrapple(w, payload, performance.now()); });

    channel.on('broadcast', { event: 'jump' }, ({ payload }) => {
      if (!current()) return;
      const p = payload && w.others.get(payload.id);
      const now = performance.now();
      if (p && now - (p.jumpAt || -1e9) > JUMP_MS) p.jumpAt = now;
    });

    channel.on('broadcast', { event: 'fight' }, ({ payload }) => {
      if (!current()) return;
      if (!payload || mapId !== 'hall') return;
      const a = payload.id;
      const v = payload.v;
      if (grappleBusy(w,a) || grappleBusy(w,v) || a === v || !w.others.has(a) || (v !== w.id && !w.others.has(v))) return;
      if (w.slams.some((q) => q.a === a || q.v === a || q.a === v || q.v === v)) return; // somebody is already busy
      const now = performance.now();
      const kind = payload.k === 'jab' ? 'jab' : payload.k === 'choke' ? 'choke' : payload.k === 'feast' ? 'feast' : 'slam';
      if (w.safe && (w.safe.get(v) || 0) > performance.now()) return; // just revived: untouchable for a moment
      if (now - (w.slamBy.get(a) || -1e9) < 1500) return;
      if (kind === 'choke' || kind === 'feast') {
        if (now - (w.ultBy.get(a) || -1e9) < CHOKE_CD * 0.6) return; // an ultimate can't be spammed
        w.ultBy.set(a, now);
      }
      w.slamBy.set(a, now);
      const ax = clamp(num(payload.ax, 0), 0, WCOLS);
      const ay = clamp(num(payload.ay, 0), 0, WROWS);
      // if I'm the one being hit, my own position is the truth
      const vx = v === w.id && w.me ? w.me.x : clamp(num(payload.vx, ax), 0, WCOLS);
      const vy = v === w.id && w.me ? w.me.y : clamp(num(payload.vy, ay), 0, WROWS);
      beginFight(w, kind, a, v, ax, ay, vx, vy, now);
    });

    channel.on('broadcast', { event: 'say' }, ({ payload }) => {
      if (!current()) return;
      if (!payload || payload.id === w.id || !w.others.has(payload.id)) return;
      const text = safeText(payload.text);
      if (text) w.say.set(payload.id, { text, until: performance.now() + BUBBLE_MS });
    });

    channel.on('broadcast', { event: 'portal' }, ({ payload }) => {
      if (!current() || mapId !== 'hall' || !payload || !Array.isArray(payload.ids) || !payload.ids.includes(w.id)) return;
      const sender = w.others.get(payload.id);
      const portal = portalNear(MAPS.hall, w.me);
      if (grappleBusy(w,w.id) || !sender || !portal || portal.id !== payload.portal || w.slams.some(q => q.a === w.id || q.v === w.id)) return;
      if (Math.hypot(sender.tx * WCOLS - portal.x, sender.ty * WROWS - portal.y) > portal.radius + 0.75) return;
      changeRoom(w, portal.to, setMapId);
    });

    channel.on('presence', { event: 'sync' }, () => {
      if (!current()) return;
      const state = channel.presenceState();
      const ids = Object.keys(state);
      const hasNewPlayers = ids.some(
  id => id !== w.id && !w.others.has(id)
);

if (hasNewPlayers && w.subscribed) {
  sendPosition();

  channel.send({
    type: 'broadcast',
    event: 'position-request',
    payload: { id: w.id },
  });
}
      setOnline(ids.length);
      if (mapId === 'boss' && ids.includes(w.id) && !w.bossReady && !readyTimer) {
        channel.send({type:'broadcast',event:'boss-request',payload:{id:w.id}});
        readyTimer = setTimeout(() => { if (current()) w.bossReady = true; }, 1200);
      }
      ids.forEach((id) => {
        if (id === w.id) return;
        const list = state[id] || [];
        const meta = list[list.length - 1] || {};
        const existing = w.others.get(id);
        if (existing) {
          existing.name = safeName(meta.name);
          existing.avatar = safeAvatar(meta.avatar);
        } else {
          const x = clamp(num(meta.x, 0.5), 0.02, 0.98);
          const y = clamp(num(meta.y, 0.5), 0.02, 0.98);
          w.others.set(id, { x, y, tx: x, ty: y, name: safeName(meta.name), avatar: safeAvatar(meta.avatar) });
        }
      });
      Array.from(w.others.keys()).forEach((id) => {
        if (!state[id]) { w.others.delete(id); w.say.delete(id); }
      });
    });

   
channel.subscribe((status) => {
  if (!current()) return;

  if (status === 'SUBSCRIBED') {
    w.subscribed = true;

    w.track();
    sendPosition();

    channel.send({
      type: 'broadcast',
      event: 'position-request',
      payload: { id: w.id },
    });

    clearInterval(positionTimer);

    positionTimer = setInterval(() => {
      sendPosition();
    }, 1000);
  } else {
    w.subscribed = false;
    clearInterval(positionTimer);
  }
});


    return () => {
      clearInterval(positionTimer);
      clearTimeout(readyTimer);
      clearGrapple(w);
      w.bossReady = false;
      w.subscribed = false;
      w.channel = null;
      w.track = null;
      w.others.clear();
      w.say.clear();
      chatClient.removeChannel(channel);
    };
  }, [active, mapId, world, identity, setOnline, setMapId]);

}
