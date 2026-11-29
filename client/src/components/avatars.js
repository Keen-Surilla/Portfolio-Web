import React from 'react';

// Small line-drawn avatars (original artwork). Used in the chat and drawn on the game canvas.
export const AVATAR_COUNT = 8; // keep in sync with the avatar check in the SQL files

const HAIR = [
  (f) => `<path d="M12 15c0-6 2.5-9 6-9s6 3 6 9c-1.5-3-4-4-6-4s-4.5 1-6 4z" fill="${f}"/>`,
  (f) => `<g fill="${f}"><circle cx="13" cy="10" r="3"/><circle cx="18" cy="7.5" r="3"/><circle cx="23" cy="10" r="3"/></g>`,
  (f) => `<g fill="${f}"><circle cx="18" cy="6" r="3"/><path d="M12 14c0-4 3-6 6-6s6 2 6 6c-2-2-4-3-6-3s-4 1-6 3z"/></g>`,
  () => '<path d="M12 16V9c0-3 3-4 6-4s6 1 6 4v7"/>',
  (f) => `<g fill="${f}"><path d="M11 13c1-5 4-7 7-7s6 2 7 7z"/><path d="M18 13h9"/></g>`,
  (f) => `<path d="M12 13l1.5-7 2.5 4 2-6 2 6 2.5-4 1.5 7z" fill="${f}"/>`,
  () => '<g><circle cx="15.5" cy="16.2" r="2.3"/><circle cx="20.5" cy="16.2" r="2.3"/><path d="M17.8 16.2h.4"/></g>',
  () => '<g><path d="M12 11h12" stroke-width="2.2"/><path d="M12 14c0-3 2-4 6-4s6 1 6 4"/></g>',
];

// Returns the avatar as an SVG string. In the page the colors follow the theme; for the canvas pass real colors.
export const avatarSvg = (id, fg = 'currentColor', bg = 'var(--bg)', size = '100%') => {
  const i = id >= 0 && id < AVATAR_COUNT ? id : 0;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="${size}" height="${size}" fill="none" stroke="${fg}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">` +
    '<path d="M6 36c0-8 5-11 12-11s12 3 12 11"/>' +
    (i % 2 === 1 ? '<path d="M15 25l3 4 3-4"/>' : '') +
    `<ellipse cx="18" cy="16" rx="6" ry="7" fill="${bg}"/>` +
    HAIR[i](fg) +
    `<circle cx="15.5" cy="16.5" r=".8" fill="${fg}" stroke="none"/><circle cx="20.5" cy="16.5" r=".8" fill="${fg}" stroke="none"/>` +
    '</svg>'
  );
};

// The strings above are fixed artwork written in this file, never visitor input.
export const Avatar = ({ id }) => (
  <span className="avatar-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: avatarSvg(id) }} />
);