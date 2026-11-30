import React from 'react';
import { HEROES, heroInner, heroSvg } from '../utils/heroes';

// The look of each avatar lives in utils/heroes.js, so the chat and the game room always show the same heroes.
export const AVATAR_COUNT = HEROES.length;
export const AVATAR_NAMES = HEROES.map((h) => h.name);

// Round portrait used in the chat (the markup comes from fixed colours in heroes.js, never from user text).
export const Avatar = ({ id = 0 }) => (
  <svg
    className="avatar-art"
    viewBox="0 0 64 64"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: heroInner(id, true) }}
  />
);

// The hero's head on a transparent background, for the game canvas.
export const avatarSvg = (id, fg, bg, size = 128) => heroSvg(id, size, false);

export default Avatar;