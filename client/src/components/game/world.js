import { FURNITURE, R, WALL, WCOLS, WROWS } from './constants';

export const EDGE = 0.6;  // how close you can get to the side and bottom walls
export const blocked = (x, y) =>
  x < EDGE || y < WALL + 0.35 || x > WCOLS - EDGE || y > WROWS - EDGE ||
  FURNITURE.some((f) => x + R > f.x && x - R < f.x + f.w && y + R > f.y && y - R < f.y + f.h);

export const spawn = () => {
  for (let i = 0; i < 80; i += 1) {
    const x = WCOLS * (0.1 + Math.random() * 0.8);
    const y = WROWS * (0.1 + Math.random() * 0.8);
    if (!blocked(x, y)) return { x, y };
  }
  return { x: WCOLS / 2, y: WROWS / 2 };
};