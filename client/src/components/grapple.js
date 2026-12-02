import { WCOLS, WROWS } from './constants';
import { MAPS } from './maps';
import { blocked } from './world';

const RANGE = 1.2;
const DURATION = 6000;
const zone = p => p && Math.hypot(p.x - MAPS.hall.spawn.x, p.y - MAPS.hall.spawn.y) <= 5;
const state = w => w.grapple || (w.grapple = { links: new Map(), immune: new Map(), flight: null, pending: null });
const pos = (w, id) => id === w.id ? w.me : (() => { const p = w.others.get(id); return p && { x: p.x * WCOLS, y: p.y * WROWS }; })();
const send = (w, p) => { if (w.subscribed && w.channel) w.channel.send({ type: 'broadcast', event: 'grapple', payload: { ...p, id: w.id } }); };
export const grappleLink = (w, id) => [...state(w).links.values()].find(g => g.a === id || g.v === id);
export const grappleBusy = (w, id) => !!grappleLink(w, id) || (id === w.id ? !!state(w).flight : !!w.others.get(id)?.grappleAir);
const fighting = (w, id) => w.slams.some(q => q.a === id || q.v === id);
export function clearGrapple(w) { delete w.grapple; }
function release(w, g, now, dir) {
  const s = state(w);
  s.links.delete(g.v); s.immune.set(g.v, now + 2000);
  if (g.v === w.id && dir) {
    const len = Math.hypot(dir.x, dir.y) || 1;
    s.flight = { vx: dir.x / len * 8, vy: dir.y / len * 8, z: 1.1, vz: 4, age: 0, rest: 0 };
  }
}
export function receiveGrapple(w, p, now) {
  if (w.mapId !== 'hall' || !p || !w.others.has(p.id)) return;
  const s = state(w);
  if (p.kind === 'request' && p.v === w.id) {
    const a = pos(w, p.id), v = w.me;
    if (!zone(a) || !zone(v) || Math.hypot(a.x-v.x,a.y-v.y) > RANGE + .35 || grappleBusy(w,w.id) || grappleBusy(w,p.id) || fighting(w,w.id) || fighting(w,p.id) || (s.immune.get(w.id)||0)>now || s.pending) return;
    const g = { a:p.id, v:w.id, token:p.token, start:now, escape:0, lastDir:'', lastInput:0 };
    s.links.set(w.id,g); send(w,{kind:'accept',a:g.a,token:g.token});
  } else if (p.kind === 'accept' && typeof p.token === 'string' && w.others.has(p.id) && (p.a === w.id || w.others.has(p.a))) {
    if (p.a === w.id && s.pending?.token !== p.token) return;
    if (grappleBusy(w,p.a) || grappleBusy(w,p.id)) return;
    s.pending = null;
    s.links.set(p.id,{a:p.a,v:p.id,token:p.token,start:now,escape:0,lastDir:'',lastInput:0});
  } else if (p.kind === 'release') {
    const g = s.links.get(p.v);
    if (!g || g.token !== p.token || (p.id !== g.a && p.id !== g.v)) return;
    const dir = p.id === g.a && Number.isFinite(p.dx) && Number.isFinite(p.dy) && Math.hypot(p.dx,p.dy) > .1 ? {x:p.dx,y:p.dy} : null;
    release(w,g,now,dir);
  }
}
export function stepGrapple(w, now, dt, dx, dy) {
  const s = state(w);
  if (w.mapId !== 'hall') return { locked:false, carrying:false };
  if (s.pending && now > s.pending.until) s.pending = null;
  for (const g of s.links.values()) {
    if (!pos(w,g.a) || !pos(w,g.v) || now-g.start>DURATION+500) release(w,g,now);
  }
  let g = grappleLink(w,w.id);
  if (g && g.v === w.id) {
    const a = pos(w,g.a);
    if (a) { w.me.x=a.x; w.me.y=a.y; }
    const key = `${dx},${dy}`;
    if (now-g.lastInput>90 && ((dx||dy) && key!==g.lastDir || w.wantSlam)) { g.escape++; g.lastInput=now; }
    g.lastDir=key;
    w.wantSlam=false; w.wantChoke=false; w.wantJump=false;
    if (g.escape>=6 || now-g.start>=DURATION) { send(w,{kind:'release',v:g.v,token:g.token}); release(w,g,now); }
    return {locked:true,carrying:false};
  }
  if (s.flight) {
    const f=s.flight; f.age+=dt;
    if (f.rest>0) { f.rest-=dt; if(f.rest<=0) s.flight=null; }
    else {
      const nx=w.me.x+f.vx*dt, ny=w.me.y+f.vy*dt;
      if (!blocked(nx,w.me.y)) w.me.x=nx; else f.vx*=-.35;
      if (!blocked(w.me.x,ny)) w.me.y=ny; else f.vy*=-.35;
      f.vz-=18*dt; f.z+=f.vz*dt;
      f.vx*=Math.exp(-1.1*dt); f.vy*=Math.exp(-1.1*dt);
      if(f.z<=0) { f.z=0; if(f.vz < -3 && !f.bounced) {f.bounced=true;f.vz=2.2;f.vx*=.45;f.vy*=.45;} else {f.rest=.5;w.shakeUntil=now+160;w.shakeAmp=3;} }
    }
    w.wantSlam=false;w.wantChoke=false;w.wantJump=false;
    return {locked:true,carrying:false};
  }
  if (g && g.a===w.id) {
    if(w.wantChoke || now-g.start>=DURATION) {
      const dir=w.wantChoke ? (w.dir || {x:0,y:1}) : null;
      send(w,{kind:'release',v:g.v,token:g.token,dx:dir?.x,dy:dir?.y});release(w,g,now);
    }
    w.wantChoke=false;w.wantSlam=false;w.wantJump=false;
    return {locked:false,carrying:true};
  }
  if(w.wantChoke && zone(w.me) && !fighting(w,w.id) && !w.transitioning) {
    let target=null,best=RANGE;
    w.others.forEach((p,id)=>{ const v=pos(w,id);const d=Math.hypot(v.x-w.me.x,v.y-w.me.y);if(zone(v)&&d<best&&!grappleBusy(w,id)&&!fighting(w,id)&&(s.immune.get(id)||0)<=now){best=d;target=id;} });
    if(target && !s.pending && w.subscribed) {const token=`${w.id}:${now}`;s.pending={token,until:now+1200};send(w,{kind:'request',v:target,token});w.wantChoke=false;}
  }
  return {locked:false,carrying:false};
}
export function grapplePose(w,id,now) {
  const g=grappleLink(w,id);
  if(g?.a===id) return {armsUp:1};
  if(g?.v===id) {const a=pos(w,g.a);if(a)return {mx:a.x,my:a.y,z:1.25*Math.min(1,(now-g.start)/220),rot:Math.sin(now/75)*.18,armsUp:1};}
  const f=id===w.id?state(w).flight:w.others.get(id)?.grappleAir;
  return f ? {z:f.z,rot:f.rest?1.2:Math.sin(f.age*8)*1.2,armsUp:1} : {};
}
export function grappleAir(w) {const f=state(w).flight;return f?{z:f.z,age:f.age,rest:f.rest}:null;}
