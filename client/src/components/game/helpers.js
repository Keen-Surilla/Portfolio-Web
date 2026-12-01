import { AVATAR_COUNT } from '../avatars';
import { MAX_TEXT } from './constants';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
// Everything that arrives from other visitors is cleaned before it is drawn.
export const safeName = (v) => String(v || '').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 24) || 'guest';
export const safeAvatar = (v) => { const n = parseInt(v, 10); return n >= 0 && n < AVATAR_COUNT ? n : 0; };
export const safeText = (v) => String(v || '').replace(/\p{Cc}/gu, '').trim().slice(0, MAX_TEXT);

// A stable number per player, so everybody's walk cycle is slightly different.
export const seedOf = (id) => {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 628) / 100;
};

export const lerp = (a, b, u) => a + (b - a) * u;
export const ease = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };