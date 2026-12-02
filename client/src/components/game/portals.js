import { clearGrapple, grappleBusy } from './grapple';
import { MAPS, portalNear } from './maps';
import { WCOLS, WROWS } from './constants';
import { resetPlayerHealth } from './playerHealth';

export function changeRoom(w, to, setMapId) {
  if (!MAPS[to] || w.mapId === to) return;
  clearGrapple(w);
  w.mapId = to;
  resetPlayerHealth(w);
  w.boss = null; w.bossReady = false; w.bossSent = -Infinity;
  w.subscribed = false;
  w.me = { ...MAPS[to].spawn };
  w.others.clear(); w.say.clear(); w.safe.clear();
  w.slamBy.clear(); w.ultBy.clear();
  w.slams = []; w.fx = []; w.blood = []; w.stains = [];
  w.banner = null; w.target = null; w.monTarget = null;
  w.wantSlam = false; w.wantChoke = false; w.wantJump = false;
  w.jumpAt = -1e9; w.shakeUntil = 0; w.runAmt = 0;
  w.cam.init = false; w.sent = { x: null, y: null };
  setMapId(to);
}

export function enterPortal(w, portal, setMapId) {
  if (grappleBusy(w,w.id)) return;
  if (w.subscribed && w.channel && w.mapId === 'hall') {
    const ids = [...w.others].filter(([id, p]) => !grappleBusy(w,id) &&
      portalNear(MAPS.hall, { x: p.tx * WCOLS, y: p.ty * WROWS })?.id === portal.id
    ).map(([id]) => id);
    if (ids.length) {
      const channel = w.channel;
      w.transitioning = true;
      Promise.resolve(channel.send({ type: 'broadcast', event: 'portal', payload: { id: w.id, ids, portal: portal.id } }))
        .catch(() => {}).finally(() => { w.transitioning = false; if (w.channel === channel && w.mapId === 'hall') changeRoom(w, portal.to, setMapId); });
      return;
    }
  }
  changeRoom(w, portal.to, setMapId);
}
