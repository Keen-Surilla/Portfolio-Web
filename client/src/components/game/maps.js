import { WCOLS, WROWS, WALL, FURNITURE } from './constants';
export const MAPS = {
  hall: { id: 'hall', name: 'Great Hall', canDie: false, hasBoss: false, furniture: FURNITURE,
    spawn: { x: WCOLS / 2, y: 4 },
    portals: [{ id: 'to-boss', x: WCOLS / 2, y: WALL + 0.5, radius: 1.6, to: 'boss', label: 'Enter' }] },
  boss: { id: 'boss', name: 'Boss Chamber', canDie: true, hasBoss: true, furniture: [],
    spawn: { x: WCOLS / 2, y: WROWS - 4 },
    portals: [{ id: 'to-hall', x: WCOLS / 2, y: WROWS - 1, radius: 1.6, to: 'hall', label: 'Flee' }] },
};
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const portalNear = (map, p) => p && map.portals.find(po => dist(p, po) <= po.radius);
