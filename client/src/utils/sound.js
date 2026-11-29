// Sounds for the portfolio itself (hover and click). The sidebar button turns them on or off.
// The game's footsteps and bumps are separate and always play.
const KEY = 'community-sound-muted';
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}

export const isMuted = () => muted;

export const setMuted = (value) => {
  muted = !!value;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
  window.dispatchEvent(new CustomEvent('community-sound', { detail: { muted } }));
};

export const onMutedChange = (fn) => {
  const handler = (e) => fn(e.detail.muted);
  window.addEventListener('community-sound', handler);
  return () => window.removeEventListener('community-sound', handler);
};

// ---- the sounds themselves (made in the browser, no files) ----
let ctx = null;

// Browsers only allow audio after the first click or key press, so this is called from those.
const unlock = () => {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
};

const blip = (from, to, duration, volume) => {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(t); osc.stop(t + duration + 0.02);
};

const playHover = () => blip(1800, 1200, 0.05, 0.06); // a soft tick
const playClick = () => blip(900, 520, 0.07, 0.09);     // a short tap

const INTERACTIVE = 'a, button, [role="button"], summary, select, input[type="submit"], input[type="checkbox"], input[type="radio"]';

// Finds the thing under the mouse that reacts to hover: a link or button, or anything that shows the hand cursor
// (cards, rows, images with a click handler). Returns the outermost such element, or null.
const hoverTarget = (node) => {
  const el = node && node.nodeType === 1 ? node : node && node.parentElement;
  if (!el || !el.closest) return null;
  const named = el.closest(INTERACTIVE);
  if (named) return named;
  let top = null;
  for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (window.getComputedStyle(n).cursor === 'pointer') top = n; else break;
  }
  return top;
};

// Plays a tick when the mouse moves onto something hoverable, and a tap when it is clicked.
export const startUiSounds = () => {
  let lastHover = null;
  let lastAt = 0;
  const onOver = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = hoverTarget(e.target);
    if (!el) { lastHover = null; return; }
    if (el === lastHover) return;
    lastHover = el;
    const now = performance.now();
    if (now - lastAt < 40) return; // no machine-gun ticks when the mouse flies across many items
    lastAt = now;
    playHover();
  };
  const onDown = () => unlock();
  const onClick = (e) => {
    if (hoverTarget(e.target)) setTimeout(playClick, 0); // after the click is handled, so turning sound on gives a tap
  };
  document.addEventListener('pointerover', onOver, true);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onDown, true);
  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('pointerover', onOver, true);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onDown, true);
    document.removeEventListener('click', onClick, true);
  };
};