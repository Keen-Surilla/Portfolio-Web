// The room is a fixed-size box (in tiles). Everybody sees the same room and nobody can leave it.
export const VCOLS = 15;    // the box you look through, in tiles (stays this size)
export const VROWS = 11;
export const WCOLS = 36;    // the whole map, in tiles (much bigger than the box)
export const WROWS = 24;
export const SPEED = 4;     // tiles per second
export const SPEED_RUN = 6.8; // hold Shift
export const JUMP_MS = 600;   // Space
export const JUMP_H = 0.8;    // how high a jump goes, in tiles
export const NEAR = 1.7;      // how close (tiles) you must be to someone to attack them
export const SLAM_CD = 4000;  // wait between your own attacks
export const CHOKE_CD = 15000; // the ultimate (Q): wait between chokes
export const CHOKE_DUR = 4100; // how long a choke lasts, in ms
// ---- Ultimate no. 2: GLUTTON’S ABSOLUTION (kind 'feast' in the code). Q picks it or the choke at random. Times are seconds into the move. ----
// Windup (the dash) -> hit check (you must be in reach) -> cutscene lock (both locked) -> phases 1 to 5 -> clean-up and cooldown.
export const FEAST = {
  chance: 0.5,         // chance that Q picks Glutton’s Absolution instead of the choke
  dur: 6800,           // total length in ms (after the poster pause)
  suck: [0.3, 0.8],    // phase 1, capture: the victim is pulled into the mouth between these times
  chewTo: 1.5,         // phase 1 ends: the lump has slid down into the belly
  bloodTo: 2.5,        // phase 2 ends: digesting in the belly (the skeleton shows through)
  spitAt: 3.0,         // phase 3: the lump comes back up, the caster burps, then spits out the acid-coated skeleton
  landAt: 3.45,        // when the bones hit the ground
  soulFrom: 3.8,       // phase 4: the soul rises
  reviveFrom: 5.0,     // phase 5: golden light, the bones dissolve, the victim is restored
  invuln: 1500,        // ms nobody can attack the revived player
};
export const isUlt = (q) => q.kind === 'choke' || q.kind === 'feast';
export const FREEZE_MS = 1750; // the two people in a choke hold still this long while the CHOKE poster is on screen (the rest of the room keeps going)
export const SEND_MS = 200; // position updates per player: 5 per second
export const R = 0.3;       // player radius in tiles
export const BUBBLE_MS = 7000;
export const MAX_TEXT = 80;

// Roaming monsters (they live on your own screen: other visitors do not see them)
export const MON_N = 5;          // how many are alive at once
export const MON_HP = 3;         // hits to kill one
export const MON_SPEED = 1.1;    // tiles per second
export const MON_RESPAWN = 5000; // ms until a dead one comes back somewhere else
export const PUNCH_CD = 380;     // wait between your hits on a monster (E)

export const WALL = 2;      // the brick wall along the top of the map, in tiles

// Furniture in tile coordinates (x, y, width, height of its footprint). Players can't walk through it.
// `look` picks how gameArt.js paints it; it is drawn taller than its footprint so it stands up off the floor.
export const FURNITURE = [
  // along the back wall
  { x: 3.6, y: 2, w: 2.4, h: 0.7, look: 'shelf' },
  { x: 9.4, y: 2, w: 2.4, h: 0.7, look: 'shelf' },
  { x: 13, y: 2, w: 1.8, h: 0.7, look: 'weapons' },
  { x: 21.6, y: 2, w: 1.8, h: 0.7, look: 'weapons' },
  { x: 24.8, y: 2, w: 2, h: 0.7, look: 'shelf' },
  { x: 30.6, y: 2, w: 2.2, h: 0.7, look: 'shelf' },
  // the feast table at the end of the red carpet, and its bench
  { x: 15.5, y: 10, w: 5, h: 1.6, look: 'table' },
  { x: 15.9, y: 12.4, w: 4.2, h: 0.9, look: 'bench' },
  // the rest of the room
  { x: 5, y: 11, w: 3.4, h: 1.5, look: 'altar' },
  { x: 27, y: 13, w: 3.6, h: 1.6, look: 'chests' },
  { x: 27, y: 19, w: 3.4, h: 0.9, look: 'bench' },
  { x: 1.2, y: 6, w: 2, h: 1.4, look: 'barrels' },
  { x: 1, y: 15, w: 1, h: 0.8, look: 'barrel' },
  { x: 34.4, y: 6, w: 1, h: 1.5, look: 'crate' },
  { x: 2.2, y: 20, w: 1, h: 1.5, look: 'crate' },
  { x: 14, y: 21.4, w: 2, h: 1.4, look: 'barrels' },
];

export const KEYS = {
  w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  shift: 'run',
};