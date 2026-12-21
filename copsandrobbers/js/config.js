// =====================================================================
// COPS AND ROBBERS — config: names, city layout, catalog, tuning.
// Every story name is a placeholder until Elijah picks the real ones:
// change them here and they change everywhere.
// =====================================================================
export const NAMES = {
  city: '[CITY]',
  downtown: 'DOWNTOWN',
  flats: 'THE FLATS',
  rival: '[RIVAL]',          // the rival cop (robbers track)
  rivalFull: 'OFFICER [RIVAL]',
  boss: '[BOSS]',            // the crime boss who runs the bar
  fixer: '[FIXER]',          // your crew contact
  chop: '[CHOP]',            // chop shop owner
  bar: "[BOSS]'S BAR",
};

export const SAVE_KEY = 'copsrobbers_save_v1';
export const MUTE_KEY = 'copsrobbers_mute';
export const GORE_KEY = 'copsrobbers_gore';
export const GAME_ID = 'copsrobbers';

// ---------------------------------------------------------------- city grid
// 6 x 6 blocks. Roads run on the grid lines; blocks sit between them.
// North half (z < 0) is DOWNTOWN, south half (z > 0) is THE FLATS.
export const NBLK = 6;
export const BLK = 50;            // block size (sidewalk included)
export const ROAD = 14;           // road width
export const PITCH = BLK + ROAD;  // 64
export const HALF = (NBLK / 2) * PITCH; // 192 — outer road centre lines at +/-192
export const WALK = 4;            // sidewalk width
export const LANE = 3.5;          // lane centre offset from road centre
export const roadC = i => -HALF + i * PITCH;                  // road centre line i (0..6)
export const blkMin = j => roadC(j) + ROAD / 2;               // block j spans [blkMin, blkMin + BLK]
export const blkCenter = j => roadC(j) + PITCH / 2;
export const WORLD = HALF + ROAD / 2 + 2;                     // walls just outside the ring road

// special blocks [bx, bz]
export const SPOTS = {
  safehouse: { b: [1, 4], side: 'n' },   // door faces the road to the north of the block
  chop: { b: [4, 5], side: 'n' },
  bar: { b: [2, 3], side: 's' },
  pharmacy: { b: [4, 2], side: 'w' },
  warehouse: { b: [0, 5], side: 'e' },
  precinct: { b: [3, 0], side: 's' },
  park: { b: [2, 1] },
  stores: [{ b: [0, 4], side: 'e' }, { b: [3, 4], side: 's' }, { b: [1, 1], side: 's' }, { b: [5, 2], side: 'w' }],
  gym: { b: [3, 1], side: 'e' },        // the Joyride car is parked outside
};

// ---------------------------------------------------------------- tuning
export const T = {
  walk: 2.4, run: 6.0,
  playerHp: 100,
  copHp: 60, rivalHp: 260, gangHp: 55, pedHp: 30,
  pedCount: 24, trafficCount: 14, parkedCount: 10, patrolCount: 2,
  spawnMin: 55, spawnMax: 105, despawn: 130,
  sight: 48,                         // how far cops see the player
  carRadius: 1.05,                   // per circle (each car is two circles)
};

// ---------------------------------------------------------------- weapons
export const WEAPONS = {
  fists: { name: 'FISTS', rate: 0.42, dmg: 12, range: 1.9, melee: true },
  pistol: { name: 'PISTOL', rate: 0.32, dmg: 26, range: 42, spread: 0.06, pellets: 1, snd: 'pistol', price: 300, ammoPack: 24, ammoPrice: 60 },
  smg: { name: 'SMG', rate: 0.09, dmg: 14, range: 36, spread: 0.12, pellets: 1, snd: 'smg', price: 1500, ammoPack: 60, ammoPrice: 150 },
  shotgun: { name: 'SHOTGUN', rate: 0.85, dmg: 18, range: 18, spread: 0.2, pellets: 6, snd: 'shotgun', price: 1200, ammoPack: 12, ammoPrice: 120 },
};
export const WEAPON_ORDER = ['fists', 'pistol', 'smg', 'shotgun'];

// ---------------------------------------------------------------- cars
// len/wid/body/cab: proportions. spd: top speed. hp: health.
export const CARS = {
  hatch: { name: 'BEATER', len: 3.7, wid: 1.75, bodyH: 0.62, cabH: 0.55, cabL: 0.55, cabOff: -0.05, spd: 20, acc: 9, hp: 80, price: 800, sell: 250 },
  sedan: { name: 'SEDAN', len: 4.4, wid: 1.85, bodyH: 0.6, cabH: 0.52, cabL: 0.48, cabOff: -0.05, spd: 23, acc: 10, hp: 100, price: 2500, sell: 500 },
  pickup: { name: 'PICKUP', len: 4.8, wid: 1.95, bodyH: 0.75, cabH: 0.6, cabL: 0.32, cabOff: 0.12, spd: 21, acc: 9, hp: 130, price: 1800, sell: 450, bed: true },
  muscle: { name: 'MUSCLE', len: 4.6, wid: 1.9, bodyH: 0.55, cabH: 0.45, cabL: 0.4, cabOff: -0.12, spd: 29, acc: 13, hp: 100, price: 4000, sell: 900 },
  van: { name: 'VAN', len: 4.8, wid: 2.0, bodyH: 0.9, cabH: 0.85, cabL: 0.72, cabOff: -0.05, spd: 18, acc: 7, hp: 150, price: 2000, sell: 400 },
  cruiser: { name: 'POLICE CRUISER', len: 4.6, wid: 1.9, bodyH: 0.6, cabH: 0.52, cabL: 0.46, cabOff: -0.05, spd: 27, acc: 12, hp: 140, sell: 0, cop: true },
  unmarked: { name: 'UNMARKED', len: 4.6, wid: 1.9, bodyH: 0.6, cabH: 0.5, cabL: 0.46, cabOff: -0.05, spd: 28, acc: 13, hp: 200, sell: 0, cop: true },
};
export const TRAFFIC_TYPES = ['hatch', 'hatch', 'sedan', 'sedan', 'sedan', 'pickup', 'van', 'muscle'];
export const BUY_CARS = ['hatch', 'sedan', 'pickup', 'van', 'muscle'];
export const CAR_COLORS = ['#7a1e1e', '#1e3a6a', '#2a2a2e', '#c8c8c0', '#6a6a5a', '#3a5a3a', '#8a6a2a', '#5a2a5a', '#b8b0a0', '#284858', '#9a4a1a', '#404850'];

// ---------------------------------------------------------------- character creator
export const SKINS = ['#f1c9a5', '#e0ac82', '#c68a5e', '#a06a42', '#7a4a2a', '#4e2e1a'];
export const HAIR_COLS = ['#1a1410', '#4a2e1a', '#8a5a2a', '#c8a060', '#9a9a9a', '#6a1a12'];
export const BASE_SHIRTS = ['#e8e8e8', '#1e1e22', '#7a1e1e', '#1e3a6a', '#3a5a3a', '#8a7a5a'];
export const EXTRA_SHIRTS = ['#ff8a1a', '#d8c020', '#7a2a8a', '#2a8a8a', '#c84a8a', '#4a2a1a', '#5a6a7a', '#a8e0ff'];
export const BASE_PANTS = ['#2a3048', '#1a1a1e', '#6a5a40', '#4a4a50'];
export const EXTRA_PANTS = ['#8a1a1a', '#e8e0d0', '#3a4a2a', '#1a3a5a'];
export const HAIR_M = ['short', 'buzz', 'none'];
export const HAIR_F = ['long', 'bun', 'short'];

// wardrobe — bought with cash, then picked in the wardrobe
export const CLOTHES = [
  { id: 'colors', slot: 'pack', name: 'MORE SHIRT + PANTS COLORS', price: 150 },
  { id: 'hoodie', slot: 'top', name: 'HOODIE', price: 200 },
  { id: 'track', slot: 'top', name: 'TRACKSUIT JACKET', price: 350 },
  { id: 'leather', slot: 'top', name: 'LEATHER JACKET', price: 600 },
  { id: 'cap', slot: 'hat', name: 'BALL CAP', price: 80 },
  { id: 'beanie', slot: 'hat', name: 'BEANIE', price: 60 },
  { id: 'shades', slot: 'face', name: 'SHADES', price: 120 },
  { id: 'chain', slot: 'neck', name: 'GOLD CHAIN', price: 900 },
];

// ---------------------------------------------------------------- product (bought at the safe house, sold on corners)
export const PRODUCT = {
  weed: { name: 'WEED', buy: 20, sell: [35, 55] },
  pills: { name: 'PILLS', buy: 40, sell: [70, 110] },
};
export const ARMOR_PRICE = 250;

// ---------------------------------------------------------------- crimes: base Heat added (doubled + 0.5 when a cop sees it)
export const CRIME = {
  punch: 0.15, mug: 0.4, carjack: 0.4, shots: 0.06, kill: 1.0, hitrun: 0.6,
  store: 2.0, hitCop: 1.0, killCop: 1.6, sale: 0, explode: 1.0,
};
