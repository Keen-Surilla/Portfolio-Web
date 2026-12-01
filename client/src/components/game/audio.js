// Sounds are made with the browser's audio API, so there are no files to load.
// Browsers only allow audio after a click or key press, so it starts on the first key.
export const makeAudio = () => {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return { ctx, buf };
};

export const playStep = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 700 + Math.random() * 400;
  filter.Q.value = 0.9;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.14, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.08);
};

export const playBump = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.28, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.18);
};

export const playJump = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(260, t);
  osc.frequency.exponentialRampToValueAtTime(560, t + 0.12);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.1, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.16);
};

// The slam: a deep thud with a crack of noise on top.
export const playSlam = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110, t);
  osc.frequency.exponentialRampToValueAtTime(26, t + 0.4);
  const g1 = a.ctx.createGain();
  g1.gain.setValueAtTime(0.55, t);
  g1.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  osc.connect(g1); g1.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.45);
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const g2 = a.ctx.createGain();
  g2.gain.setValueAtTime(0.4, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  src.connect(g2); g2.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.1);
};

// A short, hard thump for every jab.
export const playPunch = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.09);
  const g1 = a.ctx.createGain();
  g1.gain.setValueAtTime(0.32, t);
  g1.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  osc.connect(g1); g1.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.12);
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  const g2 = a.ctx.createGain();
  g2.gain.setValueAtTime(0.22, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  src.connect(g2); g2.connect(a.ctx.destination);
  src.start(t); src.stop(t + 0.07);
};

// The choke: a low, rasping noise while the victim is held, ending in a wet thump.
export const playChoke = (a) => {
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf;
  src.loop = true;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(180, t + 1.8);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.3, t + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 1.95);
};

// Sprays blood droplets from a spot (x, y in tiles, z = height in tiles). They fall, then leave a stain on the floor.
export const playGulp = (a) => { // a wet swallow
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(260, t);
  osc.frequency.exponentialRampToValueAtTime(60, t + 0.28);
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.32, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
  osc.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.34);
};

export const playBurp = (a) => { // a big, rumbling burp
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const osc = a.ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(95, t);
  osc.frequency.linearRampToValueAtTime(70, t + 0.15);
  osc.frequency.linearRampToValueAtTime(110, t + 0.3);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.65);
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.35, t + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  osc.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  osc.start(t); osc.stop(t + 0.72);
};

export const playSizzle = (a) => { // acid hissing on bone
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.buf; src.loop = true;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'highpass'; filter.frequency.value = 3800;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0.16, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
  src.connect(filter); filter.connect(gain); gain.connect(a.ctx.destination);
  src.start(t); src.stop(t + 1.45);
};

export const playChime = (a) => { // soft chime for the soul
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  [880, 1320].forEach((f, i) => {
    const osc = a.ctx.createOscillator();
    osc.type = 'sine'; osc.frequency.value = f;
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + i * 0.12);
    gain.gain.exponentialRampToValueAtTime(0.1, t + i * 0.12 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 1.3);
    osc.connect(gain); gain.connect(a.ctx.destination);
    osc.start(t + i * 0.12); osc.stop(t + i * 0.12 + 1.35);
  });
};

export const playHoly = (a) => { // a rising choir chord for the revival
  if (!a || a.ctx.state !== 'running') return;
  const t = a.ctx.currentTime;
  [392, 494, 587, 784].forEach((f, i) => {
    const osc = a.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f * 0.97, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.6);
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.5 + i * 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    osc.connect(gain); gain.connect(a.ctx.destination);
    osc.start(t); osc.stop(t + 2);
  });
};