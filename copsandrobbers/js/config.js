// =====================================================================
// COPS AND ROBBERS — config: names, city layout, catalog, tuning.
// Every story name is a placeholder until Elijah picks the real ones:
// change them here and they change everywhere.
// =====================================================================
export const NAMES = {
  city: '[CITY]',
  downtown: 'DOWNTOWN',
  flats: 'THE FLATS',
  docks: 'THE DOCKS',        // west waterfront (placeholder)
  hills: 'THE HILLS',        // east, the rich side (placeholder)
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
// 10 x 6 blocks. Roads run on the grid lines; blocks sit between them.
// Columns 0-1 are THE DOCKS (west), 2-7 the core, 8-9 THE HILLS (east).
// In the core, the north half (z < 0) is DOWNTOWN and the south half (z > 0) is THE FLATS.
export const NBX = 10, NBZ = 6, CORE0 = 2, CORE1 = 7;
export const BLK = 50;            // block size (sidewalk included)
export const ROAD = 14;           // road width
export const PITCH = BLK + ROAD;  // 64
export const HALFX = (NBX / 2) * PITCH; // 320 — outer road centre lines at x = +/-320
export const HALFZ = (NBZ / 2) * PITCH; // 192 — and z = +/-192
export const WALK = 4;            // sidewalk width
export const LANE = 3.5;          // lane centre offset from road centre
export const roadX = i => -HALFX + i * PITCH;                 // N-S road centre line i (0..10)
export const roadZ = j => -HALFZ + j * PITCH;                 // E-W road centre line j (0..6)
export const blkMinX = i => roadX(i) + ROAD / 2;              // block column i spans [blkMinX, blkMinX + BLK]
export const blkMinZ = j => roadZ(j) + ROAD / 2;
export const blkCenterX = i => roadX(i) + PITCH / 2;
export const blkCenterZ = j => roadZ(j) + PITCH / 2;
export const WORLDX = HALFX + ROAD / 2 + 2, WORLDZ = HALFZ + ROAD / 2 + 2;   // walls just outside the ring road
// which neighborhood a block / a point is in
export const hoodOf = (bx, bz) => bx < CORE0 ? 'docks' : bx > CORE1 ? 'hills' : bz < NBZ / 2 ? 'down' : 'flats';
export const hoodAt = (x, z) => x < roadX(CORE0) ? 'docks' : x > roadX(CORE1 + 1) ? 'hills' : z < 0 ? 'down' : 'flats';
export const HOODS = ['down', 'flats', 'docks', 'hills'];
export const HOOD_NAME = { down: 'DOWNTOWN', flats: 'THE FLATS', docks: 'THE DOCKS', hills: 'THE HILLS' };

// special blocks [bx, bz]
// special blocks [bx, bz] (absolute grid: the core starts at column 2)
export const SPOTS = {
  safehouse: { b: [3, 4], side: 'n' },   // door faces the road to the north of the block
  chop: { b: [6, 5], side: 'n' },
  bar: { b: [4, 3], side: 's' },
  pharmacy: { b: [6, 2], side: 'w' },
  warehouse: { b: [2, 5], side: 'e' },
  precinct: { b: [5, 0], side: 's' },
  park: { b: [4, 1] },
  stores: [{ b: [2, 4], side: 'e' }, { b: [5, 4], side: 's' }, { b: [3, 1], side: 's' }, { b: [7, 2], side: 'w' }, { b: [0, 3], side: 'e' }],
  gym: { b: [5, 1], side: 'e' },
  // homes you can buy (open world)
  studio: { b: [6, 3], side: 'n' },
  rowhouse: { b: [4, 5], side: 'n' },
  penthouse: { b: [4, 0], side: 's' },
  // businesses you can buy
  laundromat: { b: [7, 4], side: 'w' },
  carwash: { b: [3, 5], side: 'n' },
  pizza: { b: [7, 1], side: 'w' },
  diner: { b: [2, 2], side: 'e' },
  taco: { b: [7, 3], side: 'w' },
  hospital: { b: [3, 0], side: 's' },
  // the new hoods
  loft: { b: [1, 2], side: 'e' },
  autobody: { b: [1, 4], side: 'e' },
  depot: { b: [0, 1], side: 'e' },
  pawn: { b: [5, 3], side: 's' },
  nightclub: { b: [6, 1], side: 's' },
  bank: { b: [8, 2], side: 'w' },
  mansion: { b: [9, 1], side: 'w' },
  golf: { b: [9, 4], side: 'w' },
  // big-job places (Dec 29 2026)
  jewelry: { b: [5, 2], side: 'n' },
  estate: { b: [9, 3], side: 'w' },
  // businesses you can only rob / shake down (Dec 31 2026)
  barber: { b: [2, 3], side: 'n' },
  nails: { b: [2, 1], side: 'e' },
  phones: { b: [6, 0], side: 's' },
  liquor: { b: [1, 1], side: 'e' },
  tattoo: { b: [4, 4], side: 'e' },
  gas: { b: [0, 4], side: 'e' },
  motel: { b: [1, 5], side: 'n' },
  speedwash: { b: [7, 5], side: 'n' },
  checks: { b: [6, 4], side: 'w' },
  sneakers: { b: [3, 2], side: 'e' },
  sportsbar: { b: [1, 3], side: 'e' },
  dispensary: { b: [8, 1], side: 'w' },
  gold: { b: [4, 2], side: 's' },
};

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
  fists: { name: 'FISTS', rate: 0.42, dmg: 12, range: 1.9, melee: true },
  pistol: { name: 'PISTOL', rate: 0.32, dmg: 26, range: 42, spread: 0.06, pellets: 1, snd: 'pistol', price: 300, ammoPack: 24, ammoPrice: 60 },
  smg: { name: 'SMG', rate: 0.09, dmg: 14, range: 36, spread: 0.12, pellets: 1, snd: 'smg', price: 1500, ammoPack: 60, ammoPrice: 150 },
  shotgun: { name: 'SHOTGUN', rate: 0.85, dmg: 18, range: 18, spread: 0.2, pellets: 6, snd: 'shotgun', price: 1200, ammoPack: 12, ammoPrice: 120 },
  bottle: { name: 'BOTTLES', rate: 0.9, range: 12, thrown: true },   // throw one to lure guards away (not a weapon)
};
export const WEAPON_ORDER = ['fists', 'pistol', 'smg', 'shotgun', 'bottle'];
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
  { id: 'stickup', name: 'THE BACK ROOM', lvl: 1, cred: 0, xp: 80, tier: 's', desc: 'Bookie cash in a corner store\'s back-office safe. Make the clerk open it. ' + NAMES.fixer + ' takes 40%.' },
  { id: 'corner', name: 'CORNER TAKEOVER', lvl: 1, cred: 0, xp: 70, tier: 's', desc: 'A crew is selling on ' + NAMES.boss + '\'s corner. Run them off, then hold it for a minute. Buyers pay extra.' },
  { id: 'getaway', name: 'GETAWAY DRIVER', lvl: 1, cred: 0, xp: 70, tier: 's', desc: 'A crew just hit a store. Get a car, pick them up with the cops on you, lose them, get them to the drop.' },
  { id: 'cartheft', name: 'THE ORDER', lvl: 2, cred: 0, xp: 150, tier: 'm', desc: NAMES.chop + ' has a buyer for 3 cars. 15 minutes. Every car comes with a problem.' },
  { id: 'package', name: 'PACKAGE RUN', lvl: 2, cred: 0, xp: 70, tier: 's', desc: 'Take ' + NAMES.fixer + '\'s package across town before the clock runs out. Cops are stopping cars.' },
  { id: 'repo', name: 'REPO', lvl: 3, cred: 0, xp: 70, tier: 's', desc: 'Take back a car from a guy who stopped paying. He won\'t like it. Bring it to ' + NAMES.chop + '\'s lot.' },
  { id: 'snitch', name: 'SNITCH HUNT', lvl: 3, cred: 0, xp: 80, tier: 's', desc: 'Somebody\'s about to talk to ' + NAMES.rival + '. You get a description. Find him first.' },
  { id: 'hijack', name: 'TRUCK HIJACK', lvl: 6, cred: 0, xp: 160, tier: 'm', desc: 'A delivery truck full of something worth stealing. Stop it, take it, bring it to the old warehouse.' },
  { id: 'race', name: 'STREET RACE', lvl: 6, cred: 0, xp: 140, tier: 'm', desc: '$500 to enter. Beat 3 cars through 6 checkpoints across the city. Winner takes the pot.' },
  { id: 'stash', name: 'STASH HOUSE', lvl: 8, cred: 25, xp: 180, tier: 'm', desc: 'A rival crew keeps product and cash in the old warehouse. Guards on a route. Quiet pays extra.' },
  { id: 'racket', name: 'PROTECTION RACKET', lvl: 9, cred: 25, xp: 170, tier: 'm', desc: 'Three businesses start paying ' + NAMES.boss + ' today. Lean on the owners. Whoever says no gets his place wrecked.' },
  { id: 'insurance', name: 'INSURANCE JOB', lvl: 11, cred: 0, xp: 170, tier: 'm', desc: 'An owner wants his own place trashed for the insurance money. Wreck it in 60 seconds and get out.' },
  { id: 'prison', name: 'PRISON VAN', lvl: 12, cred: 50, xp: 220, tier: 'm', desc: 'One of ' + NAMES.boss + '\'s guys is on his way to prison. Stop the van, get him out, lose 4 stars.' },
  { id: 'collections', name: 'COLLECTIONS', lvl: 4, cred: 25, xp: 80, tier: 's', desc: 'Three people owe ' + NAMES.boss + '. Collect.' },
  { id: 'pharmacy', name: 'PHARMACY BREAK-IN', lvl: 7, cred: 25, xp: 120, tier: 'm', desc: 'Night job. Pick the lock, grab the stock, watch the guards.' },
  { id: 'deal', name: 'THE BUY', lvl: 10, cred: 50, xp: 200, tier: 'm', desc: 'Watch ' + NAMES.fixer + '\'s back at a big buy. It might be a setup.' },
  { id: 'hit', name: 'THE HIT', lvl: 16, cred: 50, xp: 450, tier: 'b', desc: 'A contract from ' + NAMES.boss + '. The target has bodyguards and a car to run to. Silenced and no stars pays a bonus.' },
  { id: 'container', name: 'CONTAINER HEIST', lvl: 18, cred: 50, xp: 450, tier: 'b', desc: 'One container in a Docks yard is full of money. You get the number. Cut it open and truck it out.' },
  { id: 'armored', name: 'ARMORED TRUCK', lvl: 15, cred: 50, xp: 400, tier: 'b', desc: 'Stop an armored truck, deal with the guards, crack the back. Lose 4 stars.' },
  { id: 'jewelry', name: 'JEWELRY STORE', lvl: 20, cred: 50, xp: 500, tier: 'b', desc: 'Smash the display cases in the downtown jewelry store. The alarm goes off with the first one. Grab what you can.' },
  { id: 'mansion', name: 'MANSION BURGLARY', lvl: 22, cred: 50, xp: 550, tier: 'b', desc: 'A Hills estate at night: the alarm panel, guards, a dog, a safe, and two paintings worth stealing.' },
  { id: 'cards', name: 'THE CARD GAME', lvl: 27, cred: 50, xp: 650, tier: 'b', desc: 'High-stakes poker in the golf club\'s back room. Stick up the table and take the pot. Their bodyguards are armed.' },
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
  studio: { name: 'FLATS STUDIO', hood: 'flats', base: 15000, next: 'loft', garage: 2, lvl: 3 },
  loft: { name: 'DOCKS LOFT', hood: 'docks', base: 40000, next: 'rowhouse', garage: 2, lvl: 6 },
  rowhouse: { name: 'FLATS ROWHOUSE', hood: 'flats', base: 90000, next: 'penthouse', garage: 3, lvl: 10 },
  penthouse: { name: 'DOWNTOWN PENTHOUSE', hood: 'down', base: 2500000, next: 'mansion', garage: 6, lvl: 25 },
  mansion: { name: 'HILLS MANSION', hood: 'hills', base: 10000000, next: null, garage: 10, lvl: 35 },
};
// businesses: earn per real hour while you're away, up to cap hours. Upgrades: +50% each, 2 levels.
export const BUSINESSES = {
  laundromat: { name: 'LAUNDROMAT', price: 40000, rate: 400, lvl: 3 },
  carwash: { name: 'CAR WASH', price: 120000, rate: 1100, lvl: 8 },
  pizza: { name: 'PIZZA PLACE', price: 350000, rate: 2800, lvl: 15 },
  taco: { name: 'TACO SPOT', price: 80000, rate: 750, lvl: 6 },
  diner: { name: 'DINER', price: 200000, rate: 1800, lvl: 12 },
  pawn: { name: 'PAWN SHOP', price: 750000, rate: 5000, lvl: 18, perk: 'SELL GUNS HERE' },
  autobody: { name: 'AUTO BODY', price: 2000000, rate: 12000, lvl: 22, perk: 'FREE RESPRAY: DRIVE UP TO DROP 2 STARS' },
  golf: { name: 'GOLF CLUB', price: 5000000, rate: 25000, lvl: 27, guards: 1 },
  nightclub: { name: 'NIGHTCLUB', price: 10000000, rate: 40000, lvl: 30, guards: 2 },
};
// food: each item heals a set amount; order as much as you want (health stops at 100)
export const FOOD = {
  diner: [{ id: 'donut', name: 'COFFEE + DONUT', hp: 10, price: 8 }, { id: 'burger', name: 'BURGER', hp: 25, price: 15 }, { id: 'breakfast', name: 'FULL BREAKFAST', hp: 50, price: 30 }, { id: 'works', name: 'THE WORKS', hp: 100, price: 55 }],
  taco: [{ id: 'taco', name: 'TACO', hp: 10, price: 4 }, { id: 'burrito', name: 'BURRITO', hp: 30, price: 12 }, { id: 'plate', name: 'PLATE', hp: 60, price: 25 }],
  pizza: [{ id: 'slice', name: 'SLICE', hp: 15, price: 6 }, { id: 'combo', name: 'TWO SLICES + SODA', hp: 35, price: 14 }, { id: 'pie', name: 'WHOLE PIE', hp: 100, price: 40 }],
};
// corner store snacks: carried (max 5 total), eaten from the phone or pause menu, never lost
export const SNACKS = { chips: { name: 'CHIPS', hp: 10, price: 5 }, energy: { name: 'ENERGY DRINK', hp: 15, price: 8 }, jerky: { name: 'JERKY', hp: 20, price: 12 } };
export const SNACK_MAX = 5;
export const HOSPITAL_PRICE = 100;
export const BIZ_CAP_HOURS = 8;
// businesses you can't buy: rob the register, shake them down (Protection Racket), torch them (Insurance Job).
// tier s = small, m = mid. rob = register range. racket = what the owner pays a week (before level scaling).
export const ROB_BIZ = {
  barber: { name: 'BARBER SHOP', tier: 's', rob: [150, 350], racket: 1000, guards: 0 },
  nails: { name: 'NAIL SALON', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  phones: { name: 'PHONE REPAIR', tier: 's', rob: [200, 400], racket: 1000, guards: 0 },
  liquor: { name: 'LIQUOR STORE', tier: 's', rob: [220, 400], racket: 1100, guards: 0 },
  tattoo: { name: 'TATTOO SHOP', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  gas: { name: 'GAS STATION', tier: 's', rob: [200, 400], racket: 1100, guards: 0 },
  motel: { name: 'MOTEL', tier: 's', rob: [150, 350], racket: 1000, guards: 0 },
  speedwash: { name: 'SPEED WASH', tier: 's', rob: [180, 380], racket: 1000, guards: 0 },
  checks: { name: 'CHECK CASHING', tier: 'm', rob: [900, 1500], racket: 2600, guards: 1 },
  sneakers: { name: 'SNEAKER STORE', tier: 'm', rob: [600, 1200], racket: 2400, guards: 1 },
  sportsbar: { name: 'SPORTS BAR', tier: 'm', rob: [700, 1300], racket: 2500, guards: 1 },
  dispensary: { name: 'DISPENSARY', tier: 'm', rob: [900, 1500], racket: 2600, guards: 1 },
  gold: { name: 'WE BUY GOLD', tier: 'm', rob: [800, 1500], racket: 2500, guards: 1 },
};
