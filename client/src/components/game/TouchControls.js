import React, { useRef, useState } from 'react';

// On-screen joystick: drag to walk in 8 directions, push right out to the edge of the ring to run.
export const Joystick = ({ onMove, onEnd }) => {
  const ref = useRef(null);
  const pid = useRef(null);
  const [k, setK] = useState({ x: 0, y: 0, run: false, on: false });
  const read = (e) => {
    const r = ref.current.getBoundingClientRect();
    const R = r.width / 2;
    const dx = e.clientX - (r.left + R);
    const dy = e.clientY - (r.top + R);
    const len = Math.hypot(dx, dy);
    const reach = R * 0.62; // how far the knob itself travels
    const c = len > reach ? reach / len : 1;
    const ux = len ? dx / len : 0;
    const uy = len ? dy / len : 0;
    const live = len > R * 0.22; // small dead zone in the middle
    const run = live && len > R * 0.95;
    setK({ x: dx * c, y: dy * c, run, on: true });
    onMove({ l: live && ux < -0.38, r: live && ux > 0.38, u: live && uy < -0.38, d: live && uy > 0.38, run });
  };
  const end = () => {
    if (pid.current === null) return;
    pid.current = null;
    setK({ x: 0, y: 0, run: false, on: false });
    onEnd();
  };
  return (
    <div
      ref={ref}
      className={`gm-stick${k.on ? ' on' : ''}${k.run ? ' run' : ''}`}
      role="group"
      aria-label="Move: drag the stick, push to the edge to run"
      onPointerDown={(e) => { e.preventDefault(); pid.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); read(e); }}
      onPointerMove={(e) => { if (pid.current === e.pointerId) read(e); }}
      onPointerUp={(e) => { if (pid.current === e.pointerId) end(); }}
      onPointerCancel={(e) => { if (pid.current === e.pointerId) end(); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="gm-stick-arrows" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M50 12 L58 24 H42 Z M50 88 L58 76 H42 Z M12 50 L24 42 V58 Z M88 50 L76 42 V58 Z" />
      </svg>
      <span className="gm-knob" style={{ transform: `translate(${k.x}px, ${k.y}px)` }} />
      {k.run && <span className="gm-runtag">run</span>}
    </div>
  );
};

export const ActBtn = ({ cls, label, aria, onPress }) => {
  const [down, setDown] = useState(false);
  const lastPress = useRef(-Infinity);
  const up = () => setDown(false);
  const press = (e) => {
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    if (now - lastPress.current < 160) return;
    lastPress.current = now;
    setDown(true);
    onPress(e);
  };
  return (
    <button type="button" className={`gm-btn ${cls}${down ? ' down' : ''}`}
      aria-label={aria}
      onPointerDown={press} onTouchStart={press}
      onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
      onTouchEnd={up} onTouchCancel={up}
      onClick={(e) => { if (e.detail === 0 || performance.now() - lastPress.current > 500) press(e); up(); }}
      onContextMenu={(e) => e.preventDefault()}>
      {label}
    </button>
  );
};
