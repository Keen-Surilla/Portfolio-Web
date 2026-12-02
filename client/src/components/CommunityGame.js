import React, { useEffect, useRef, useState } from 'react';
import './CommunityGame.css';
import './CommunityGameTouch.css';
import { chatClient } from '../utils/communitySupabase';
import useMedia from './game/useMedia';
import { Joystick, ActBtn } from './game/TouchControls';
import { VCOLS, VROWS, BUBBLE_MS, MON_N, KEYS } from './game/constants';
import { safeText } from './game/helpers';
import { makeAudio } from './game/audio';
import { spawn } from './game/world';
import { loadMons, freshMonster } from './game/monsters';

import useGameNetwork from './game/useGameNetwork';
import useGameLoop from './game/useGameLoop';

// Kept so anything that imports { useMedia } from './CommunityGame' keeps working.
export { useMedia };

const CommunityGame = ({ active, name, avatar, onClose, compact = false, hidden = false, onOnline }) => {
  const canvasRef = useRef(null);
  const identity = useRef({ name, avatar });
  identity.current = { name, avatar };
  const world = useRef(null);
  if (!world.current) {
    world.current = {
      id: `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
      dim: { w: 0, h: 0, tile: 40, ox: 0, oy: 0 },
      me: null,
      mapId: 'hall',
      others: new Map(), // positions are stored as fractions of the room (0 to 1)
      say: new Map(),    // chat bubbles: id -> { text, until }
      keys: new Set(),
      channel: null,
      subscribed: false,
      cam: { x: 0, y: 0, init: false },
      audio: null,
      stepTimer: 0,
      stuck: false,
      lastSent: 0,
      sent: { x: null, y: null },
      jumpAt: -1e9,      // when I last jumped
      slams: [],         // slams in progress: everybody runs the same animation
      slamBy: new Map(), // who slammed last (stops spam from other visitors)
      fx: [],            // impact effects
      lastSlam: -1e9,
      lastChoke: -1e9,   // when I last used the ultimate
      ultBy: new Map(),  // who choked last (stops spam from other visitors)
      blood: [],         // blood droplets in the air
      stains: [],        // blood on the floor
      banner: null,      // the big "CHOKE!" banner: { at, sub }
      shakeUntil: 0,
      shakeAmp: 0,
      target: null,      // the visitor close enough to slam, if any
      wantJump: false,
      wantSlam: false,
      wantChoke: false,
      wantGrab: false,
      wantThrow: false,
      dir: { x: 1, y: 0 }, // the way I last moved (speed lines and the lean follow it)
      runAmt: 0,           // 0 to 1: how strongly the sprint effects show
      mons: [],            // the roaming monsters
      monTarget: null,     // the monster close enough to hit, if any
      kills: 0,
      safe: new Map(),     // id -> time until they can be attacked again (just revived)
      lastPunch: -1e9,
      punchAt: -1e9,
      punchSide: 1,
      face: 1,
    };
  }
  const [grabMessage, setGrabMessage] = useState('');
  world.current.grabMessage = setGrabMessage;
  const [mapId, setMapId] = useState('hall');
  const [focused, setFocused] = useState(false);
  const [online, setOnline] = useState(0);
  const [layout, setLayout] = useState({ cx: 0, cy: 0, top: 0, right: 0, w: 0, h: 0 });
  const coarse = useMedia('(any-pointer: coarse)');                   // a touch screen: show the joystick
  const hasCursor = useMedia('(hover: hover) and (pointer: fine)'); // a mouse: clicking outside the room exits
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  useEffect(() => { if (onOnline) onOnline(online); }, [online, onOnline]);

  // Touch screens: while the game is showing, a long press must never select text or pop up Copy / Select All.
  useEffect(() => {
    if (!active || hidden || !coarse) return undefined;
    const body = document.body;
    const prev = body.style.userSelect;
    const prevWebkit = body.style.webkitUserSelect;
    body.style.userSelect = 'none';
    body.style.webkitUserSelect = 'none';
    const clear = () => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return; // typing is fine
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    };
    const stop = (e) => {
      const el = e.target;
      if (el && el.closest && el.closest('.game-canvas')) e.preventDefault();
    };
    document.addEventListener('selectionchange', clear);
    document.addEventListener('contextmenu', stop);
    return () => {
      document.removeEventListener('selectionchange', clear);
      document.removeEventListener('contextmenu', stop);
      body.style.userSelect = prev;
      body.style.webkitUserSelect = prevWebkit;
    };
  }, [active, hidden, coarse]);

  // Place me in the room before anything connects.
  useEffect(() => {
    if (!active) return;
    const w = world.current;
    if (!w.me) w.me = spawn();
    if (!w.safe) w.safe = new Map();
    if (!w.mons || !w.mons.length) {
      w.mons = Array.from({ length: MON_N }, (_, i) => freshMonster(w.me, i));
      loadMons(w);
    }
  }, [active]);

  useGameNetwork({ active, world, identity, setOnline, mapId, setMapId });

  // Join (or update) once a name is chosen.
  useEffect(() => {
    const w = world.current;
    if (w.track) w.track();
  }, [name, avatar, active]);

  // The chat announces each message it sends; it shows above my head and goes out to everyone else.
  useEffect(() => {
    if (!active) return undefined;
    const w = world.current;
    const onSay = (e) => {
      const text = safeText(e.detail && e.detail.text);
      if (!text || !identity.current.name) return;
      w.say.set(w.id, { text, until: performance.now() + BUBBLE_MS });
      if (w.channel && w.subscribed) {
        w.channel.send({ type: 'broadcast', event: 'say', payload: { id: w.id, text } });
      }
    };
    window.addEventListener('community-say', onSay);
    return () => window.removeEventListener('community-say', onSay);
  }, [active]);

  useGameLoop({ active, compact, coarse, canvasRef, world, identity, hiddenRef, setLayout, setMapId });

  const setKey = (e, down) => {
    const w = world.current;
    if (down) {
      if (!w.audio) w.audio = makeAudio();
      if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
    }
    const key = e.key.toLowerCase();
    if (key === ' ' || key === 'spacebar') { // jump
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantJump = true;
      return;
    }
    if (key === 'g' || key === 't') {
      e.preventDefault();
      if (down && !e.repeat && identity.current.name && w.mapId === 'hall') w[key === 'g' ? 'wantGrab' : 'wantThrow'] = true;
      return;
    }
    if (key === 'q') { // the ultimate: choke
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantChoke = true;
      return;
    }
    if (key === 'e') { // slam
      e.preventDefault();
      if (down && !e.repeat && identity.current.name) world.current.wantSlam = true;
      return;
    }
    const dir = KEYS[key];
    if (!dir) return;
    e.preventDefault();
    if (down) world.current.keys.add(dir); else world.current.keys.delete(dir);
  };

  // Clicking inside the room starts the game; clicking anywhere else closes the chat and goes back to the site.
  const insideRoom = (e) => {
    const d = world.current.dim;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return x >= d.ox && x <= d.ox + VCOLS * d.tile && y >= d.oy && y <= d.oy + VROWS * d.tile;
  };
  const handleDown = (e) => { if (hasCursor && !insideRoom(e)) { e.preventDefault(); if (onClose) onClose(); } };
  const handleMove = (e) => { if (hasCursor) e.currentTarget.style.cursor = insideRoom(e) ? 'pointer' : 'default'; };

  // Touch screens: the joystick sets the same keys the keyboard does.
  const stickMove = (v) => {
    const w = world.current;
    if (!w.audio) w.audio = makeAudio();
    if (w.audio && w.audio.ctx.state === 'suspended') w.audio.ctx.resume();
    setFocused(true);
    const set = (key, on) => { if (on) w.keys.add(key); else w.keys.delete(key); };
    set('left', v.l); set('right', v.r); set('up', v.u); set('down', v.d); set('run', v.run);
  };
  const stickEnd = () => ['left', 'right', 'up', 'down', 'run'].forEach((key) => world.current.keys.delete(key));
  const tap = (flag) => (e) => {
    if (e.cancelable) e.preventDefault();
    const w = world.current;
    if (!identity.current.name) return;
    w[flag] = true;
    setFocused(true);
    try {
      if (!w.audio) w.audio = makeAudio();
      if (w.audio?.ctx?.state === 'suspended') w.audio.ctx.resume().catch(() => {});
    } catch (error) { console.warn('Game audio unavailable', error); }
  };

  if (!chatClient) return null;

  const live = focused || coarse; // a touch screen has no keyboard focus to wait for
  const showHint = coarse ? !name : !focused;
  const shut = { display: hidden ? 'none' : undefined };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`game-canvas${live ? '' : ' is-blurred'}`}
        style={{ ...shut, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' }}
        tabIndex={0}
        aria-label="Roaming room: use WASD, the arrow keys or the on-screen joystick, Shift to run, Space to jump, E to attack someone nearby or hit a monster, Q for ultimate, G to grab, T to throw"
        onMouseDown={handleDown}
        onMouseMove={handleMove}
        onContextMenu={(e) => { if (coarse) e.preventDefault(); }}
        onKeyDown={(e) => setKey(e, true)}
        onKeyUp={(e) => setKey(e, false)}
        onFocus={() => setFocused(true)}
        onBlur={() => { world.current.keys.clear(); setFocused(false); }}
      />
      {!hidden && !compact && (
        <div className="game-head gm-ui" style={{ top: layout.top - 34, right: layout.right }}>
          <span>{online} online</span>
          {!coarse && <span>wasd move · shift run · space jump · e interact / attack · q ult · g grab · t throw</span>}
        </div>
      )}
      {coarse && !hidden && (
        <div
          className={`gm-ui gm-controls ${compact ? 'is-dock' : 'is-under'}`}
          style={compact ? undefined : { top: Math.min(layout.top + layout.h + 14, window.innerHeight - (mapId === 'hall' ? 210 : 160)), right: layout.right, width: layout.w }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Joystick onMove={stickMove} onEnd={stickEnd} />
          <div className="gm-action-stack">
          {mapId === 'hall' && grabMessage && <span className="gm-grab-feedback" role="status">{grabMessage}</span>}
          {mapId === 'hall' && <div className="gm-grapple-actions">
            <ActBtn cls="gm-grab" label="GRAB" aria="Grab nearby player" onPress={tap('wantGrab')} />
            <ActBtn cls="gm-throw" label="THROW" aria="Throw carried player" onPress={tap('wantThrow')} />
          </div>}
          <div className="gm-acts">
            <ActBtn cls="gm-choke" label="ULT" aria="Choke ultimate" onPress={tap('wantChoke')} />
            <ActBtn cls="gm-jump" label="JUMP" aria="Jump" onPress={tap('wantJump')} />
            <ActBtn cls="gm-hit" label="HIT" aria="Interact with portal or attack" onPress={tap('wantSlam')} />
          </div>
          </div>
        </div>
      )}
      {showHint && !hidden && (
        <div className="game-hint" aria-hidden="true" style={{ left: layout.cx, top: layout.cy }}>
          {name ? (
            <>
              click to play <span className="game-dot">·</span>
              {['W', 'A', 'S', 'D'].map((c) => <kbd key={c} className="game-key">{c}</kbd>)}
            </>
          ) : (compact ? 'pick a name in the chat tab to play' : 'pick a name in the chat to play')}
        </div>
      )}
    </>
  );
};

export default CommunityGame;
