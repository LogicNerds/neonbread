// =====================================================================
// COPS AND ROBBERS — config: names, city layout, catalog, tuning.
// Every story name is a placeholder until Elijah picks the real ones:
// change them here and they change everywhere.
// =====================================================================
import { RIVERSIDE } from './cities/riverside.js';

// city, downtown, flats, docks and hills are filled in from the city you're in (useCity below)
export const NAMES = {
  city: '', downtown: '', flats: '', docks: '', hills: '',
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

// ---------------------------------------------------------------- the city you're in
// A city is a grid of blocks (cities/*.js). Roads run on the grid lines. Some blocks are merged into bigger ones and some
// stretches of road are missing (merged blocks, the river) or walking-only, so always ask hasRoad() before driving somewhere.
// One city is loaded at a time: useCity() fills in everything below, then city.js builds it.
export const CITIES = { riverside: RIVERSIDE };
export const BLK = 50;            // block size (sidewalk included)
export const ROAD = 14;           // road width
export const PITCH = BLK + ROAD;  // 64
export const WALK = 4;            // sidewalk width
export const LANE = 3.5;          // lane centre offset from road centre
export const HOODS = ['down', 'flats', 'docks', 'hills'];   // neighborhood types; each city has its own names for them
export const HOOD_NAME = {};
export let MAP = null, NBX = 0, NBZ = 0, HALFX = 0, HALFZ = 0, WORLDX = 0, WORLDZ = 0, SPOTS = null;
let SEG = {}, CELL = {}, HOPS = {};
export const roadX = i => -HALFX + i * PITCH;                 // N-S road centre line i
export const roadZ = j => -HALFZ + j * PITCH;                 // E-W road centre line j
export const blkMinX = i => roadX(i) + ROAD / 2;              // block column i spans [blkMinX, blkMinX + BLK]
export const blkMinZ = j => roadZ(j) + ROAD / 2;
export const blkCenterX = i => roadX(i) + PITCH / 2;
export const blkCenterZ = j => roadZ(j) + PITCH / 2;
export function useCity(id) {
  const C = MAP = CITIES[id];
  NBX = C.nbx; NBZ = C.nbz; HALFX = (NBX / 2) * PITCH; HALFZ = (NBZ / 2) * PITCH;
  WORLDX = HALFX + ROAD / 2 + 2; WORLDZ = HALFZ + ROAD / 2 + 2;   // walls just outside the ring road
  SPOTS = C.spots;
  Object.assign(HOOD_NAME, C.hoods);
  NAMES.city = C.name; NAMES.downtown = C.hoods.down; NAMES.flats = C.hoods.flats; NAMES.docks = C.hoods.docks; NAMES.hills = C.hoods.hills;
  // the blocks: { b, w, h, spot | fill, x0, z0, x1, z1 }. CELL maps every grid cell to the block that covers it
  SEG = {}; CELL = {}; HOPS = {};
  C.blocks = [];
  const add = (d, more) => {
    const w = d.w || 1, h = d.h || 1, [bx, bz] = d.b;
    const B = Object.assign({ b: d.b, w, h, x0: blkMinX(bx), z0: blkMinZ(bz), x1: blkMinX(bx + w - 1) + BLK, z1: blkMinZ(bz + h - 1) + BLK }, more);
    C.blocks.push(B);
    for (let x = bx; x < bx + w; x++) for (let z = bz; z < bz + h; z++) CELL[x + ',' + z] = B;
  };
  for (const k in C.spots) if (k !== 'stores') add(C.spots[k], { spot: k });
  C.spots.stores.forEach((s, i) => add(s, { spot: 'store' + i }));
  for (const f of C.fill) add(f, { fill: f.kind, label: f.label });
  // the road stretches: 'v,i,j' runs south from corner (i, j); 'h,i,j' runs east from it
  const wet = (x, z) => C.river && z === 0 && x < C.river.cols;
  for (let i = 0; i <= NBX; i++) for (let j = 0; j < NBZ; j++) {
    const same = i > 0 && i < NBX && CELL[(i - 1) + ',' + j] && CELL[(i - 1) + ',' + j] === CELL[i + ',' + j];
    if (!same && !(C.river && j === 0 && i < C.river.cols)) SEG['v,' + i + ',' + j] = C.walk.some(w => w[0] === i && w[1] === j) ? 'walk' : 'road';
  }
  for (let i = 0; i < NBX; i++) for (let j = 0; j <= NBZ; j++) {
    const same = j > 0 && j < NBZ && CELL[i + ',' + (j - 1)] && CELL[i + ',' + (j - 1)] === CELL[i + ',' + j];
    if (!same && !(j === 0 && wet(i, 0))) SEG['h,' + i + ',' + j] = 'road';
  }
}
// ---- blocks and neighborhoods
export const cellAt = (bx, bz) => CELL[bx + ',' + bz] || null;
const cl = (v, a, b) => v < a ? a : v > b ? b : v;
export const hoodOf = (bx, bz) => MAP.hood(bx, bz);
export const hoodAt = (x, z) => MAP.hood(cl(Math.floor((x + HALFX) / PITCH), 0, NBX - 1), cl(Math.floor((z + HALFZ) / PITCH), 0, NBZ - 1));
// ---- roads. d: 0 = east, 1 = south, 2 = west, 3 = north
export const segKind = (t, i, j) => SEG[t + ',' + i + ',' + j] || null;   // 'road' | 'walk' | null
export function hasRoad(i, j, d) { return (d === 0 ? segKind('h', i, j) : d === 1 ? segKind('v', i, j) : d === 2 ? segKind('h', i - 1, j) : segKind('v', i, j - 1)) === 'road'; }
export const isCorner = (i, j) => hasRoad(i, j, 0) || hasRoad(i, j, 1) || hasRoad(i, j, 2) || hasRoad(i, j, 3);
// every stretch of road: { t, i, j, kind, x0, z0, x1, z1 } (centre line, corner to corner)
export function allSegs() {
  if (!MAP.segs) MAP.segs = Object.keys(SEG).map(k => { const [t, a, b] = k.split(','), i = +a, j = +b; return { t, i, j, kind: SEG[k], x0: roadX(i), z0: roadZ(j), x1: roadX(t === 'h' ? i + 1 : i), z1: roadZ(t === 'v' ? j + 1 : j) }; });
  return MAP.segs;
}
export const segDist = (s, x, z) => { const qx = cl(x, s.x0, s.x1), qz = cl(z, s.z0, s.z1); return Math.hypot(x - qx, z - qz); };
// how many blocks of driving from every corner to corner (ti, tj), so cars can find their way around the mall, the river...
export function hopsTo(ti, tj) {
  const key = ti + ',' + tj; if (HOPS[key]) return HOPS[key];
  const D = HOPS[key] = { [key]: 0 }, q = [[ti, tj]], dir = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  while (q.length) { const [i, j] = q.shift(); for (let d = 0; d < 4; d++) if (hasRoad(i, j, d)) { const a = i + dir[d][0], b = j + dir[d][1], k = a + ',' + b; if (D[k] == null) { D[k] = D[i + ',' + j] + 1; q.push([a, b]); } } }
  return D;
}
export function nearestCorner(x, z) {
  let b = null, bd = 1e9;
  for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) { if (!isCorner(i, j)) continue; const d = Math.hypot(roadX(i) - x, roadZ(j) - z); if (d < bd) { bd = d; b = [i, j]; } }
  return b;
}
// ---- street names
export function streetName(t, i, j) { const L = (t === 'v' ? MAP.ns[i] : MAP.ew[j]) || [], n = t === 'v' ? j : i; for (const [to, name] of L) if (n < to) return name; return ''; }
// the street you're on (or the closest one). a = the way you're facing, which decides at a corner
export function streetAt(x, z, a = 0) {
  let b = null, bs = 1e9;
  const ns = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
  for (const s of allSegs()) { const d = Math.max(0, segDist(s, x, z) - ROAD / 2 - 1) + ((s.t === 'v') === ns ? 0 : 0.5); if (d < bs) { bs = d; b = s; } }
  return b ? streetName(b.t, b.i, b.j) : '';
}
useCity('riverside');

// ---------------------------------------------------------------- tuning
export const T = {
  walk: 2.4, run: 7.0,
  playerHp: 100,
  copHp: 60, rivalHp: 260, gangHp: 55, pedHp: 30,
  pedCount: 24, trafficCount: 14, parkedCount: 10, patrolCount: 2,
  spawnMin: 55, spawnMax: 105, despawn: 130,
  sight: 48,                         // how far cops see the player
  carRadius: 1.05,                   // per circle (each car is two circles)
};

// ---------------------------------------------------------------- weapons
export const WEAPONS = {
  // prop: damage to things you can break. car: damage to cars. swing: seconds a swing takes
  fists: { name: 'FISTS', rate: 0.42, dmg: 12, range: 1.9, melee: true, prop: 10 },
  bat: { name: 'BAT', rate: 0.5, dmg: 24, range: 2.3, melee: true, tool: true, prop: 34, car: 30, swing: 0.42, price: 200, sub: 'FAST. GOOD ON PEOPLE, CARS AND SHOP WINDOWS' },
  crowbar: { name: 'CROWBAR', rate: 0.62, dmg: 28, range: 2.1, melee: true, tool: true, prop: 46, atm: 1.7, car: 38, swing: 0.5, price: 400, sub: 'SLOWER, HITS HARDER. LOCKS AND DOORS OPEN FASTER' },
  sledge: { name: 'SLEDGEHAMMER', rate: 1.0, dmg: 60, range: 2.4, melee: true, tool: true, prop: 125, car: 95, swing: 0.8, price: 1000, sub: 'SLOW. BREAKS MOST THINGS IN ONE HIT' },
  pistol: { name: 'PISTOL', rate: 0.32, dmg: 26, range: 42, spread: 0.06, pellets: 1, snd: 'pistol', price: 300, ammoPack: 24, ammoPrice: 60 },
  smg: { name: 'SMG', rate: 0.09, dmg: 14, range: 36, spread: 0.12, pellets: 1, snd: 'smg', price: 1500, ammoPack: 60, ammoPrice: 150 },
  shotgun: { name: 'SHOTGUN', rate: 0.85, dmg: 18, range: 18, spread: 0.2, pellets: 6, snd: 'shotgun', price: 1200, ammoPack: 12, ammoPrice: 120 },
  bottle: { name: 'BOTTLES', rate: 0.9, range: 12, thrown: true },   // throw one to lure guards away (not a weapon)
};
export const isGun = k => !!(WEAPONS[k] && WEAPONS[k].pellets);
export const TOOLS = ['bat', 'crowbar', 'sledge'];
export const WEAPON_ORDER = ['fists', 'bat', 'crowbar', 'sledge', 'pistol', 'smg', 'shotgun', 'bottle'];
export const SILENCED = { pistol: 1, smg: 1 };   // the silencer fits these

// ---------------------------------------------------------------- cars
// len/wid/body/cab: proportions. spd: top speed. hp: health.
export const CARS = {
  hatch: { name: 'BEATER', len: 3.7, wid: 1.75, bodyH: 0.62, cabH: 0.55, cabL: 0.55, cabOff: -0.05, spd: 20, acc: 9, hp: 80, price: 800, sell: 250 },
  sedan: { name: 'SEDAN', len: 4.4, wid: 1.85, bodyH: 0.6, cabH: 0.52, cabL: 0.48, cabOff: -0.05, spd: 23, acc: 10, hp: 100, price: 2500, sell: 500 },
  pickup: { name: 'PICKUP', len: 4.8, wid: 1.95, bodyH: 0.75, cabH: 0.6, cabL: 0.32, cabOff: 0.12, spd: 21, acc: 9, hp: 130, price: 1800, sell: 450, bed: true },
  muscle: { name: 'MUSCLE', len: 4.6, wid: 1.9, bodyH: 0.55, cabH: 0.45, cabL: 0.4, cabOff: -0.12, spd: 29, acc: 13, hp: 100, price: 4000, sell: 900 },
  van: { name: 'VAN', len: 4.8, wid: 2.0, bodyH: 0.9, cabH: 0.85, cabL: 0.72, cabOff: -0.05, spd: 18, acc: 7, hp: 150, price: 2000, sell: 400 },
  cruiser: { name: 'POLICE CRUISER', len: 4.6, wid: 1.9, bodyH: 0.6, cabH: 0.52, cabL: 0.46, cabOff: -0.05, spd: 27, acc: 12, hp: 140, sell: 0, cop: true },
  armored: { name: 'ARMORED TRUCK', len: 5.8, wid: 2.3, bodyH: 1.15, cabH: 1.0, cabL: 0.28, cabOff: 0.34, spd: 16, acc: 6, hp: 420, sell: 0 },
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
// product: one unit = an eighth of weed, a pill, a gram of coke or meth. lvl = when the supplier starts selling it.
export const PRODUCT = {
  weed: { name: 'WEED', one: 'AN EIGHTH OF WEED', short: ' × 1/8', unit: 'EIGHTH', units: 'EIGHTHS', lvl: 1, buy: 18, sell: { flats: 35, down: 50, docks: 30, hills: 60 } },
  pills: { name: 'PILLS', one: 'A PILL', short: '', unit: 'PILL', units: 'PILLS', lvl: 1, buy: 28, sell: { flats: 55, down: 85, docks: 45, hills: 120 } },
  coke: { name: 'COKE', one: 'A GRAM OF COKE', short: 'G', unit: 'GRAM', units: 'GRAMS', lvl: 8, buy: 45, sell: { flats: 75, down: 110, docks: 70, hills: 140 } },
  meth: { name: 'METH', one: 'A GRAM OF METH', short: 'G', unit: 'GRAM', units: 'GRAMS', lvl: 12, buy: 30, sell: { flats: 85, down: 60, docks: 90, hills: 50 } },
};
export const DRUG_KEYS = ['weed', 'pills', 'coke', 'meth'];
// what buyers want, by neighborhood (only drugs you've unlocked count). A buyer who wants something you don't have
// settles for something else SETTLE of the time, and pays SETTLE_PAY of that drug's price.
export const DEMAND = {
  hills: { coke: 0.45, pills: 0.35, weed: 0.2, meth: 0 },
  down: { coke: 0.35, weed: 0.35, pills: 0.3, meth: 0 },
  flats: { weed: 0.45, meth: 0.35, pills: 0.2, coke: 0 },
  docks: { meth: 0.45, pills: 0.35, weed: 0.2, coke: 0 },
};
export const SETTLE = 0.4, SETTLE_PAY = 0.85;
export const ARMOR_PRICE = 250;

// ---------------------------------------------------------------- crimes: base Heat added (doubled + 0.5 when a cop sees it)
export const CRIME = {
  punch: 0.15, mug: 0.4, carjack: 0.4, shots: 0.06, kill: 1.0, hitrun: 0.6,
  store: 2.0, hitCop: 1.0, killCop: 1.6, sale: 0, explode: 1.0,
};

// =====================================================================
// OPEN WORLD (Dec 26 2026): levels, Street Cred, jobs, homes, businesses, markets
// =====================================================================
// ranks by level (Elijah approved the names)
export const RANKS = [[1, 'NOBODY'], [3, 'CORNER BOY'], [6, 'HUSTLER'], [10, 'SHOOTER'], [15, 'EARNER'], [21, 'LIEUTENANT'], [30, 'BOSS'], [40, 'KINGPIN']];
export const xpFor = L => Math.round(100 * Math.pow(L, 1.5));   // XP needed to go from level L to L+1
// Street Cred bands (0..100). CROSSED OVER is exactly 0.
export const CRED_BANDS = [[80, 'SOLID', '#7dff8a'], [50, 'TRUSTED', '#ffd23a'], [25, 'SKETCHY', '#ff8a2a'], [1, 'RAT', '#ff3a3a'], [0, 'CROSSED OVER', '#a060ff']];
export const CRED = {   // how actions move Street Cred
  store: 2, job: 4, mug: 0.3, sale: 0.15, killCop: 1, online: 0.5,
  tip: -8, fix: -5, bailout: -5,
};
// street jobs (played in the city). lvl = unlock level, cred = minimum Street Cred (crew jobs)
// tier: s = small (2.5 min cool-off), m = mid (7.5 min), b = big (15 min). The bank has its own 30 min.
export const JOBS = [
  { id: 'stickup', name: 'THE BACK ROOM', lvl: 1, cred: 0, xp: 80, tier: 's', desc: 'Bookie cash in a Day n Nite back-office safe. Make the clerk open it. ' + NAMES.fixer + ' takes 40%.' },
  { id: 'corner', name: 'CORNER TAKEOVER', lvl: 1, cred: 0, xp: 70, tier: 's', desc: 'A crew is selling on ' + NAMES.boss + '\'s corner. Run them off, then hold it for a minute. Buyers pay extra.' },
  { id: 'getaway', name: 'GETAWAY DRIVER', lvl: 1, cred: 0, xp: 70, tier: 's', desc: 'A crew just hit a store. Get a car, pick them up with the cops on you, lose them, get them to the drop.' },
  { id: 'cartheft', name: 'THE ORDER', lvl: 2, cred: 0, xp: 150, tier: 'm', desc: NAMES.chop + ' has a buyer for 3 cars. 15 minutes. Every car comes with a problem.' },
  { id: 'package', name: 'PACKAGE RUN', lvl: 2, cred: 0, xp: 70, tier: 's', desc: 'Take ' + NAMES.fixer + '\'s package across town before the clock runs out. Cops are stopping cars.' },
  { id: 'repo', name: 'REPO', lvl: 3, cred: 0, xp: 70, tier: 's', desc: 'Take back a car from a guy who stopped paying. He won\'t like it. Bring it to ' + NAMES.chop + '\'s lot.' },
  { id: 'snitch', name: 'SNITCH HUNT', lvl: 3, cred: 0, xp: 80, tier: 's', desc: 'Somebody\'s about to talk to ' + NAMES.rival + '. You get a description. Find him first.' },
  { id: 'creep', name: 'NIGHT CREEP', lvl: 3, cred: 0, xp: 80, tier: 's', desc: 'A house in ' + NAMES.flats + ', one guy asleep in the back. Night job. Take his stuff without waking him up.' },
  { id: 'tail', name: 'THE TAIL', lvl: 5, cred: 0, xp: 85, tier: 's', desc: 'Follow a man through the mall without him noticing. Take his bag in the parking lot.' },
  { id: 'closing', name: 'CLOSING TIME', lvl: 13, cred: 25, xp: 220, tier: 'm', desc: 'Hide in the mall until it closes. Three shop safes, a few guards with flashlights.' },
  { id: 'friday', name: 'BLACK FRIDAY', lvl: 17, cred: 50, xp: 450, tier: 'b', desc: 'Doorbusters at the mall. Fight the crowd for the TVs and get them out the loading dock before security shows up.' },
  { id: 'weekend', name: 'THE WEEKEND TAKE', lvl: 24, cred: 50, xp: 600, tier: 'b', desc: 'Armed guards walk the whole mall\'s weekend cash to a truck. Take the bag before it gets there.' },
  { id: 'hijack', name: 'TRUCK HIJACK', lvl: 6, cred: 0, xp: 160, tier: 'm', desc: 'A delivery truck full of something worth stealing. Stop it, take it, bring it to the old warehouse.' },
  { id: 'race', name: 'STREET RACE', lvl: 6, cred: 0, xp: 140, tier: 'm', desc: '$500 to enter. Beat 3 cars through 6 checkpoints across the city. Winner takes the pot.' },
  { id: 'stash', name: 'STASH HOUSE', lvl: 8, cred: 25, xp: 180, tier: 'm', desc: 'A rival crew keeps product and cash in the old warehouse. Guards on a route. Quiet pays extra.' },
  { id: 'racket', name: 'PROTECTION RACKET', lvl: 9, cred: 25, xp: 170, tier: 'm', desc: 'Three businesses start paying ' + NAMES.boss + ' today. Lean on the owners. Whoever says no gets his place wrecked.' },
  { id: 'invasion', name: 'HOME INVASION', lvl: 9, cred: 25, xp: 180, tier: 'm', desc: 'A man in ' + NAMES.hills + ' owes ' + NAMES.boss + '. Kick his door in, keep a gun on him, make him open the safe before the cops come.' },
  { id: 'wrong', name: 'WRONG HOUSE', lvl: 13, cred: 0, xp: 220, tier: 'm', desc: 'An easy break-in in ' + NAMES.flats + '. Nobody\'s home. ' + NAMES.fixer + ' is almost sure.' },
  { id: 'atms', name: 'ATM SPREE', lvl: 10, cred: 0, xp: 180, tier: 'm', desc: 'Smash open 5 ATMs around the city before the bank shuts them all off. Keep what\'s inside. Every one brings more cops.' },
  { id: 'insurance', name: 'INSURANCE JOB', lvl: 11, cred: 0, xp: 170, tier: 'm', desc: 'An owner wants his own place trashed for the insurance money. Wreck it in 60 seconds and get out.' },
  { id: 'prison', name: 'PRISON VAN', lvl: 12, cred: 50, xp: 220, tier: 'm', desc: 'One of ' + NAMES.boss + '\'s guys is on his way to prison. Stop the van, get him out, lose 4 stars.' },
  { id: 'collections', name: 'COLLECTIONS', lvl: 4, cred: 25, xp: 80, tier: 's', desc: 'Three people owe ' + NAMES.boss + '. Collect.' },
  { id: 'pharmacy', name: 'PHARMACY BREAK-IN', lvl: 7, cred: 25, xp: 120, tier: 'm', desc: 'Night job. Pick the lock, grab the stock, watch the guards.' },
  { id: 'deal', name: 'THE BUY', lvl: 10, cred: 50, xp: 200, tier: 'm', desc: 'Watch ' + NAMES.fixer + '\'s back at a big buy. It might be a setup.' },
  { id: 'hit', name: 'THE HIT', lvl: 16, cred: 50, xp: 450, tier: 'b', desc: 'A contract from ' + NAMES.boss + '. The target has bodyguards and a car to run to. Silenced and no stars pays a bonus.' },
  { id: 'container', name: 'CONTAINER HEIST', lvl: 18, cred: 50, xp: 450, tier: 'b', desc: 'One container in a Hunter Park yard is full of money. You get the number. Cut it open and truck it out.' },
  { id: 'armored', name: 'ARMORED TRUCK', lvl: 15, cred: 50, xp: 400, tier: 'b', desc: 'Stop an armored truck, deal with the guards, crack the back. Lose 4 stars.' },
  { id: 'jewelry', name: 'JEWELRY STORE', lvl: 20, cred: 50, xp: 500, tier: 'b', desc: 'Smash the display cases in the downtown jewelry store. The alarm goes off with the first one. Grab what you can.' },
  { id: 'mansion', name: 'MANSION BURGLARY', lvl: 22, cred: 50, xp: 550, tier: 'b', desc: 'A Canyon Crest estate at night: the alarm panel, guards, a dog, a safe, and two paintings worth stealing.' },
  { id: 'cards', name: 'THE CARD GAME', lvl: 27, cred: 50, xp: 650, tier: 'b', desc: 'High-stakes poker in the back room at Snooty Canyon. Stick up the table and take the pot. Their bodyguards are armed.' },
  { id: 'bank', name: 'THE BANK JOB', lvl: 25, cred: 50, xp: 1000, tier: 'b', desc: 'Hit the bank in ' + NAMES.hills + '. Stick up the lobby, drill the vault, lose 5 stars.' },
];
// job cool-offs (real seconds)
export const JOB_CD = { s: 150, m: 450, b: 900 };
// hot guns picked up off people you kill
export const ARSENAL_MAX = 10;
export const HOT_SELL = 0.25, HOT_CLEAN = 0.5, PAWN_HOT = 0.15;   // fence pays 25% of shop price, cleans one for 50%; your pawn shop pays 15%
// the silencer + bottles (lure guards)
export const SILENCER_PRICE = 5000, BOTTLE_PACK = { n: 3, price: 150 };
export const DRILL_PRICE = 25000;             // bought once from the fixer, kept for every bank job
export const BANK_COOLDOWN = 30 * 60 * 1000;  // the bank job: once per 30 real minutes
// online jobs (laptop at home). cd = real minutes between runs
export const ONLINE = [
  { id: 'phish', name: 'PHISHING EMAILS', lvl: 1, pay: [80, 200], xp: 10, cd: 2, fail: 0.1 },
  { id: 'fakestore', name: 'FAKE ONLINE STORE', lvl: 4, pay: [300, 700], xp: 25, cd: 5, fail: 0.15 },
  { id: 'pump', name: 'CRYPTO PUMP AND DUMP', lvl: 9, pay: [1000, 3000], xp: 60, cd: 10, fail: 0.2 },
  { id: 'ransom', name: 'RANSOMWARE', lvl: 16, pay: [4000, 10000], xp: 150, cd: 20, fail: 0.25 },
];
// homes: base price (times the neighborhood's market index), stash cap, garage size
// stash limit = twice what the next home up costs right now (moves with the housing market); the penthouse has no limit
export const HOMES = {
  crashpad: { name: 'CRASH PAD', hood: 'flats', base: 0, next: 'studio', garage: 1, lvl: 1, free: true },
  studio: { name: 'LA SIERRA STUDIO', hood: 'flats', base: 15000, next: 'loft', garage: 2, lvl: 3 },
  loft: { name: 'HUNTER PARK LOFT', hood: 'docks', base: 40000, next: 'rowhouse', garage: 2, lvl: 6 },
  rowhouse: { name: 'LA SIERRA ROWHOUSE', hood: 'flats', base: 90000, next: 'penthouse', garage: 3, lvl: 10 },
  penthouse: { name: 'DOWNTOWN PENTHOUSE', hood: 'down', base: 2500000, next: 'mansion', garage: 6, lvl: 25 },
  mansion: { name: 'CANYON CREST MANSION', hood: 'hills', base: 10000000, next: null, garage: 10, lvl: 35 },
};
// businesses: earn per real hour while you're away, up to cap hours. Upgrades: +50% each, 2 levels.
// Elijah's names for the shops (Jan 1 2027). Real names don't take THE or YOUR in front: theName('DAY N NITE') / theName('LAUNDROMAT') = 'THE LAUNDROMAT'
export const STORE_NAME = 'DAY N NITE';
const REAL = new Set([STORE_NAME, 'CHECKER\'S PIZZA', 'ROSE\'S CAFE', 'SNOOTY CANYON GOLF CLUB', 'CUT ME BARBER SHOP', 'KAYLA\'S HAIR & NAILS', 'CRACK HOUSE PHONE REPAIR', 'PASS THE GAS', 'KNOCKERS MOTEL', 'CASH ME OUTSIDE', 'KICK IT', 'JUANA SMOKE']);
export const theName = n => REAL.has(n) || n.startsWith('THE ') ? n : 'THE ' + n;
export const yourName = n => REAL.has(n) ? n : 'YOUR ' + n;
export const BUSINESSES = {
  laundromat: { name: 'LAUNDROMAT', price: 40000, rate: 400, lvl: 3 },
  carwash: { name: 'CAR WASH', price: 120000, rate: 1100, lvl: 8 },
  pizza: { name: 'CHECKER\'S PIZZA', price: 350000, rate: 2800, lvl: 15 },
  taco: { name: 'TACO SPOT', price: 80000, rate: 750, lvl: 6 },
  diner: { name: 'ROSE\'S CAFE', price: 200000, rate: 1800, lvl: 12 },
  pawn: { name: 'PAWN SHOP', price: 750000, rate: 5000, lvl: 18, perk: 'SELL GUNS HERE' },
  autobody: { name: 'AUTO BODY', price: 2000000, rate: 12000, lvl: 22, perk: 'FREE RESPRAY: DRIVE UP TO DROP 2 STARS' },
  golf: { name: 'SNOOTY CANYON GOLF CLUB', price: 5000000, rate: 25000, lvl: 27, guards: 1 },
  nightclub: { name: 'NIGHTCLUB', price: 10000000, rate: 40000, lvl: 30, guards: 2 },
  // inside the mall (mall.js). mall: true = no door on the street
  pretzel: { name: 'PRETZEL STAND', price: 60000, rate: 550, lvl: 5, mall: true, perk: 'IN THE FASHION CENTER' },
  arcade: { name: 'ARCADE', price: 275000, rate: 2300, lvl: 14, mall: true, perk: 'IN THE FASHION CENTER. YOU PLAY FREE' },
  theater: { name: 'MOVIE THEATER', price: 1200000, rate: 7500, lvl: 20, mall: true, perk: 'IN THE FASHION CENTER' },
  mall: { name: 'FASHION CENTER', price: 25000000, rate: 85000, lvl: 40, mall: true, perk: 'THE WHOLE MALL. COLLECT AT THE MALL OFFICE' },
};
// food: each item heals a set amount; order as much as you want (health stops at 100)
// the mall's day: [from hour, shoppers inside, cars in the lot]. Closed 10 PM to 10 AM
export const MALL_DAY = [[10, 6, 4], [12, 12, 8], [17, 16, 12], [20, 5, 3]];
export const MALL_OPEN = 10, MALL_CLOSE = 22;
export const mallOpen = h => h >= MALL_OPEN && h < MALL_CLOSE;
export const mallCrowd = h => mallOpen(h) ? MALL_DAY.filter(d => h >= d[0]).pop().slice(1) : [0, 0];
export const FOOD = {
  pretzel: [{ id: 'pretzel', name: 'PRETZEL', hp: 15, price: 5 }, { id: 'cheese', name: 'PRETZEL + CHEESE', hp: 30, price: 9 }, { id: 'bucket', name: 'BUCKET OF PRETZEL BITES', hp: 60, price: 18 }],
  diner: [{ id: 'donut', name: 'COFFEE + DONUT', hp: 10, price: 8 }, { id: 'burger', name: 'BURGER', hp: 25, price: 15 }, { id: 'breakfast', name: 'FULL BREAKFAST', hp: 50, price: 30 }, { id: 'works', name: 'THE WORKS', hp: 100, price: 55 },
    { id: 'choc', name: 'CHOCOLATE CHIP COOKIE', hp: 10, price: 5 }, { id: 'smores', name: 'S\'MORES COOKIE', hp: 15, price: 7 }, { id: 'snick', name: 'SNICKERDOODLE', hp: 10, price: 5 }],
  taco: [{ id: 'taco', name: 'TACO', hp: 10, price: 4 }, { id: 'burrito', name: 'BURRITO', hp: 30, price: 12 }, { id: 'plate', name: 'PLATE', hp: 60, price: 25 }],
  pizza: [{ id: 'slice', name: 'SLICE', hp: 15, price: 6 }, { id: 'combo', name: 'TWO SLICES + SODA', hp: 35, price: 14 }, { id: 'pie', name: 'WHOLE PIE', hp: 100, price: 40 }],
};
// corner store snacks: carried (max 5 total), eaten from the phone or pause menu, never lost
export const SNACKS = { chips: { name: 'CHIPS', hp: 10, price: 5 }, energy: { name: 'ENERGY DRINK', hp: 15, price: 8 }, jerky: { name: 'JERKY', hp: 20, price: 12 } };
export const SNACK_MAX = 5, VEND_UP = 2;   // vending machines charge $2 more than the store
export const HOSPITAL_PRICE = 100;
export const BIZ_CAP_HOURS = 8;
// businesses you can't buy: rob the register, shake them down (Protection Racket), torch them (Insurance Job).
// tier s = small, m = mid. rob = register range. racket = what the owner pays a week (before level scaling).
export const ROB_BIZ = {
  barber: { name: 'CUT ME BARBER SHOP', tier: 's', rob: [150, 350], racket: 1000, guards: 0 },
  nails: { name: 'KAYLA\'S HAIR & NAILS', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  phones: { name: 'CRACK HOUSE PHONE REPAIR', tier: 's', rob: [200, 400], racket: 1000, guards: 0 },
  liquor: { name: 'LIQUOR STORE', tier: 's', rob: [220, 400], racket: 1100, guards: 0 },
  tattoo: { name: 'TATTOO SHOP', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  gas: { name: 'PASS THE GAS', tier: 's', rob: [200, 400], racket: 1100, guards: 0 },
  motel: { name: 'KNOCKERS MOTEL', tier: 's', rob: [150, 350], racket: 1000, guards: 0 },
  speedwash: { name: 'SPEED WASH', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  checks: { name: 'CASH ME OUTSIDE', tier: 'm', rob: [900, 1500], racket: 2600, guards: 1 },
  sneakers: { name: 'KICK IT', tier: 'm', rob: [600, 1200], racket: 2400, guards: 1 },
  sportsbar: { name: 'SPORTS BAR', tier: 'm', rob: [700, 1300], racket: 2500, guards: 1 },
  dispensary: { name: 'JUANA SMOKE', tier: 'm', rob: [900, 1500], racket: 2600, guards: 1 },
  vape: { name: 'VAPE SHOP', tier: 's', rob: [180, 380], racket: 1000, guards: 0, mall: true },
  clothes: { name: 'CLOTHING STORE', tier: 's', rob: [200, 420], racket: 1000, guards: 0, mall: true },
  electronics: { name: 'ELECTRONICS STORE', tier: 'm', rob: [900, 1600], racket: 2500, guards: 1, mall: true },
  deptstore: { name: 'DEPARTMENT STORE', tier: 'm', rob: [1000, 1800], racket: 2600, guards: 1, mall: true },
  gold: { name: 'WE BUY GOLD', tier: 'm', rob: [800, 1500], racket: 2500, guards: 1 },
};
