import { VCOLS, VROWS } from './constants';
import { clamp } from './helpers';

// Works out how big a tile is and where the room sits. The chat is on the left, so the room lives on the right.
export const measure = (d) => {
  d.w = window.innerWidth;
  d.h = window.innerHeight;
  if (d.compact) { // phone layout: the room is centred under the tab bar, the controls go along the bottom
    const top = 56;
    const portrait = d.h >= d.w;
    const side = d.coarse && !portrait ? 160 : 8;   // landscape: keep the sides free for the controls
    const dock = d.coarse && portrait ? 170 : 0;    // portrait: the controls sit under the room
    d.tile = Math.floor(clamp(Math.min((d.w - side * 2) / VCOLS, (d.h - top - dock - 8) / VROWS), 16, 46));
    d.ox = Math.round((d.w - VCOLS * d.tile) / 2);
    d.oy = Math.round(top + Math.max(6, (d.h - top - dock - VROWS * d.tile) / 2));
    return;
  }
  const share = d.coarse ? 0.44 : 0.30;             // tablets get a bigger room
  const spare = d.coarse ? 270 : 220;               // and leave space under it for the controls
  d.tile = Math.floor(clamp(Math.min((d.w * share) / VCOLS, (d.h - spare) / VROWS), 24, 46));
  d.ox = Math.round(d.w - VCOLS * d.tile - d.w * 0.06);
  d.oy = Math.round((d.h - VROWS * d.tile) / 2 + d.h * 0.03);
};

export const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
};

// Breaks a message into lines that fit a pixel width (also splits very long words).
export const wrap = (ctx, text, maxW, maxLines) => {
  const lines = [];
  let line = '';
  Array.from(text).forEach((ch) => {
    if (ctx.measureText(line + ch).width > maxW && line) {
      const cut = line.lastIndexOf(' ');
      if (ch !== ' ' && cut > 0) {
        lines.push(line.slice(0, cut));
        line = line.slice(cut + 1) + ch;
      } else {
        lines.push(line);
        line = ch === ' ' ? '' : ch;
      }
    } else {
      line += ch;
    }
  });
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = `${cut[maxLines - 1].slice(0, -1)}…`;
    return cut;
  }
  return lines;
};