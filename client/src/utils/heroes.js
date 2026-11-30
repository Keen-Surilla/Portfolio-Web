// The heroes: one look per avatar choice. This is just data and drawing, so the chat portraits
// (components/avatars.js) and the heroes walking around the room (gameArt.js) always match.
// Style: big round head, outlined, spiky hair, like the dungeon art.

export const HEROES = [
  { name: 'Ember', style: 'spiky', hair: '#d9481f', hairHi: '#f98a4a', skin: '#f2cba3', eyes: '#2a1722', tunic: '#35507a', trim: '#e8d9b0', pants: '#3b2f4a', cape: '#7b1e2a' },
  { name: 'Sage',  style: 'swept', hair: '#6b4426', hairHi: '#a06b3c', skin: '#e8b890', eyes: '#2a1722', tunic: '#2f7a4a', trim: '#f5cba7', pants: '#4a3b2a', cape: '#145a32' },
  { name: 'Frost', style: 'bob',   hair: '#8fd3f4', hairHi: '#d6f2ff', skin: '#f6d9bf', eyes: '#1d3a5a', tunic: '#2e86c1', trim: '#f4d03f', pants: '#2c3e50', cape: '#1b4f72' },
  { name: 'Dusk',  style: 'tuft',  hair: '#7a4bc4', hairHi: '#b693f0', skin: '#c98e62', eyes: '#2a1722', tunic: '#6a3d9a', trim: '#f9e79f', pants: '#2e2540', cape: '#512e5f' },
  { name: 'Blaze', style: 'spiky', hair: '#f0c230', hairHi: '#fff0a0', skin: '#e8b890', eyes: '#2a1722', tunic: '#d9701e', trim: '#fdebd0', pants: '#4a3326', cape: '#935116' },
  { name: 'Ivy',   style: 'bob',   hair: '#2f8f5a', hairHi: '#6fd29a', skin: '#8d5a3a', eyes: '#1a1020', tunic: '#16a085', trim: '#f7dc6f', pants: '#22343a', cape: '#0e6655' },
  { name: 'Rose',  style: 'swept', hair: '#e0508f', hairHi: '#ff9cc4', skin: '#f6d5b5', eyes: '#3a1730', tunic: '#b83a78', trim: '#fadbd8', pants: '#3a2a3f', cape: '#8e2e62' },
  { name: 'Ash',   style: 'spiky', hair: '#d8dde6', hairHi: '#ffffff', skin: '#b87a50', eyes: '#2a1722', tunic: '#6d7b86', trim: '#f4d03f', pants: '#2c2f33', cape: '#4d5656' },
];

const OUT = '#170f22';
const sk = (w = 1.8) => `stroke="${OUT}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

const pick = (id) => {
  const n = Number.isFinite(+id) ? Math.trunc(+id) : 0;
  return HEROES[((n % HEROES.length) + HEROES.length) % HEROES.length];
};

const BACK = {
  bob: (h) => `<path d="M14 30 Q14 11 32 11 Q50 11 50 30 L51 51 L42 51 L42 36 L22 36 L22 51 L13 51 Z" fill="${h.hair}" ${sk()}/>`,
};

const FRONT = {
  spiky: (h) => `<path d="M16 35 Q14 21 23 18 L20 8 L29 14 L32 4 L36 14 L44 7 L41 18 Q50 21 48 35 Q44 27 38 26 Q32 29 26 26 Q20 27 16 35 Z" fill="${h.hair}" ${sk()}/>
    <path d="M25 21 Q28 16 32 15" stroke="${h.hairHi}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  swept: (h) => `<path d="M15 36 Q13 17 30 13 Q47 12 50 30 Q51 35 48 37 Q47 28 38 26 Q30 24 23 29 Q18 31 15 36 Z" fill="${h.hair}" ${sk()}/>
    <path d="M22 20 Q27 16 34 16" stroke="${h.hairHi}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  bob: (h) => `<path d="M15 34 Q15 17 32 16 Q49 17 49 34 Q41 25 32 28 Q23 25 15 34 Z" fill="${h.hair}" ${sk()}/>
    <path d="M22 22 Q26 18 32 18" stroke="${h.hairHi}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  tuft: (h) => `<path d="M15 34 Q15 18 32 17 Q49 18 49 34 Q41 25 32 28 Q23 25 15 34 Z" fill="${h.hair}" ${sk()}/>
    <path d="M29 18 Q26 7 34 5 Q33 12 39 18 Z" fill="${h.hair}" ${sk()}/>
    <path d="M22 22 Q26 18 31 18" stroke="${h.hairHi}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
};

// The head, drawn in a 64 x 64 box. The middle of the face is at (32, 36).
const head = (h) => `
  ${(BACK[h.style] || (() => ''))(h)}
  <circle cx="17.5" cy="38" r="3.2" fill="${h.skin}" ${sk(1.6)}/><circle cx="46.5" cy="38" r="3.2" fill="${h.skin}" ${sk(1.6)}/>
  <ellipse cx="32" cy="36" rx="15" ry="14" fill="${h.skin}" ${sk(2)}/>
  <ellipse cx="25.5" cy="38" rx="2.5" ry="3.3" fill="${h.eyes}"/><ellipse cx="38.5" cy="38" rx="2.5" ry="3.3" fill="${h.eyes}"/>
  <circle cx="24.7" cy="36.6" r="1" fill="#fff"/><circle cx="37.7" cy="36.6" r="1" fill="#fff"/>
  <circle cx="21.5" cy="43.5" r="2.3" fill="#e0645a" opacity="0.35"/><circle cx="42.5" cy="43.5" r="2.3" fill="#e0645a" opacity="0.35"/>
  <path d="M29.5 44.6 Q32 46.6 34.5 44.6" fill="none" ${sk(1.5)}/>
  ${(FRONT[h.style] || FRONT.spiky)(h)}`;

// Inner markup (a 64 x 64 picture). `portrait` adds the dark background and the shoulders, for the chat.
export const heroInner = (id, portrait) => {
  const h = pick(id);
  if (!portrait) return head(h);
  return `<rect width="64" height="64" fill="#2b2040"/><circle cx="32" cy="34" r="27" fill="#4b4066" opacity="0.75"/>
  <path d="M8 66 Q9 53 23 50 L41 50 Q55 53 56 66 Z" fill="${h.tunic}" ${sk(2)}/>
  <path d="M25 50 L32 59 L39 50 Z" fill="${h.trim}" ${sk(1.4)}/>
  <rect x="12" y="60" width="40" height="3" fill="#3a2418" opacity="0.8"/>
  <g transform="translate(32 40) scale(0.88) translate(-32 -36)">${head(h)}</g>`;
};

// A complete svg picture as text (used to draw the hero's head on the game canvas).
export const heroSvg = (id, size = 128, portrait = false) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${heroInner(id, portrait)}</svg>`;