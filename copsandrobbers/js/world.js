// Everyone in the city: pedestrians, traffic, parked cars, cops, the rival, gangs.
// Movement, collisions, AI, shooting, damage, gore, pickups, explosions and Heat.
import { gunGeo } from './guns.js';
import { THREE, R, MB, makePerson, animPerson, setHandsUp, crouch, makeCar, burst, tracer, flash, bloodPool, burnCar, disposeGroup, setGun, muzzle, spinWheels } from './gfx.js';
import { CITY, pushOut, rayHit, colsNear, groundY, onWalk, inCourt, viaGate, clearOfPosts } from './city.js';
import { mallOpen, mallCrowd, NBX, NBZ, HALFX, HALFZ, hoodAt, ROAD, PITCH, LANE, roadX, roadZ, hasRoad, allSegs, segDist, hopsTo, nearestCorner, T, CARS, TRAFFIC_TYPES, CAR_COLORS, SKINS, HAIR_COLS, BASE_SHIRTS, EXTRA_SHIRTS, BASE_PANTS, WEAPONS, CRIME, NAMES, ARSENAL_MAX, SILENCED } from './config.js';
import { G, rand, irand, pick, clamp, dist, dist2, angWrap, angTo } from './state.js';
import { Snd } from './audio.js';

// ---------------------------------------------------------------- helpers
const fwd = a => [Math.sin(a), Math.cos(a)];
const right = a => [-Math.cos(a), Math.sin(a)];
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const dirAng = d => Math.atan2(DIRS[d][0], DIRS[d][1]);
export const lis = () => { const p = G.player; return p.car ? [p.car.x, p.car.z] : [p.x, p.z]; };
// sound volume by distance to the listener
export function vol(x, z) { const [lx, lz] = lis(); const d = dist(x, z, lx, lz); return clamp(1 - d / 70, 0, 1); }
export function toast(msg, col) { G.hud.toast.push({ msg, col: col || '#ffffff', t: 2.8 }); if (G.hud.toast.length > 4) G.hud.toast.shift(); }

// ---------------------------------------------------------------- people
export function randomLook() {
  const f = Math.random() < 0.45;
  return {
    gender: f ? 'f' : 'm', skin: pick(SKINS), hair: pick(f ? ['long', 'bun', 'short'] : ['short', 'buzz', 'none', 'short']), hairCol: pick(HAIR_COLS),
    shirt: pick(BASE_SHIRTS.concat(EXTRA_SHIRTS)), pants: pick(BASE_PANTS), top: pick([null, null, null, 'hoodie', 'leather', 'track']),
    hat: pick([null, null, null, null, 'cap', 'beanie']), capCol: pick(['#1e3a6a', '#7a1e1e', '#1a1a1e', '#3a5a3a']),
  };
}
export const COP_LOOK = () => ({ gender: Math.random() < 0.3 ? 'f' : 'm', skin: pick(SKINS), hair: 'short', hairCol: pick(HAIR_COLS), shirt: '#2a3a5c', pants: '#1a2238', hat: 'police', cop: true });
export const RIVAL_LOOK = { gender: 'm', skin: '#b88660', hair: 'short', hairCol: '#2a1e14', shirt: '#e8e4dc', top: 'leather', pants: '#2a2a2e', rival: true };
export const GANG_LOOK = () => Object.assign(randomLook(), { top: pick(['hoodie', 'track']), shirt: pick(['#1a1a1e', '#2a3a5a', '#3a3a3e']), gang: '#2a8ad8', hat: null });

export function addPerson(kind, x, z, look, opt = {}) {
  const m = makePerson(look);
  const p = {
    kind, x, z, a: opt.a != null ? opt.a : rand(-3, 3), y: groundY(x, z), m, look,
    hp: opt.hp || (kind === 'cop' ? T.copHp : kind === 'rival' ? T.rivalHp : kind === 'gang' ? T.gangHp : T.pedHp),
    dead: false, deadT: 0, ph: rand(0, 6), spd: 0, state: opt.state || 'walk', t: 0, shootT: rand(0.5, 1.5),
    weapon: opt.weapon || (kind === 'cop' || kind === 'rival' || kind === 'gang' ? 'pistol' : null),
    knock: 0, punch: 0, loop: null, li: 0, dir: 1, mission: !!opt.mission, flee: 0, car: null, cash: opt.cash != null ? opt.cash : irand(5, 40),
    name: opt.name || null, home: opt.home || null, tag: opt.tag || null, noDespawn: !!opt.noDespawn,
  };
  p.hpMax = p.hp;
  m.gun.visible = !!p.weapon; if (p.weapon) setGun(m, p.weapon);
  m.root.position.set(x, p.y, z); m.root.rotation.y = p.a;
  R.scene.add(m.root);
  G.peds.push(p);
  return p;
}
export function removePerson(p) {
  R.scene.remove(p.m.root); disposeGroup(p.m.root);
  const i = G.peds.indexOf(p); if (i >= 0) G.peds.splice(i, 1);
}

// ---------------------------------------------------------------- cars
let carSeq = 0;
// which of Elijah's horns a car has: short beep for the small cars, a longer blast for the big ones
const HORN = { hatch: 'horn1', sedan: 'horn2', unmarked: 'horn2', cruiser: 'horn2' };
export function addCar(type, x, z, a, opt = {}) {
  const color = opt.color || (type === 'cruiser' ? '#e8e8e8' : type === 'unmarked' ? '#1e2228' : pick(CAR_COLORS));
  const m = makeCar(type, color);
  const C = CARS[type];
  const c = { id: ++carSeq,
    type, C, x, z, a, v: 0, steer: 0, hp: opt.hp || C.hp, hpMax: C.hp, dead: false, burning: 0, color,
    driver: null, ai: opt.ai || 'parked', m, d: 0, node: null, wp: null, stuckT: 0, revT: 0, crew: [], mission: !!opt.mission,
    flee: 0, honkT: 0, smokeT: 0, cop: !!C.cop, lights: false, owned: !!opt.owned, tag: opt.tag || null, noDespawn: !!opt.noDespawn,
    driverLook: opt.driverLook || null,
  };
  m.root.position.set(x, 0, z); m.root.rotation.y = a;
  R.scene.add(m.root);
  G.cars.push(c);
  return c;
}
export function removeCar(c) {
  R.scene.remove(c.m.root); disposeGroup(c.m.root);
  if (c.m.bar) { c.m.bar.red.dispose(); c.m.bar.blue.dispose(); c.m.bar.geo.dispose(); }
  const i = G.cars.indexOf(c); if (i >= 0) G.cars.splice(i, 1);
  for (const p of c.crew) if (p.car === c) p.car = null;
}
// circles of a car (front, back)
function carCircles(c) { const [fx, fz] = fwd(c.a), o = c.C.len / 2 - c.C.wid / 2; return [[c.x + fx * o, c.z + fz * o], [c.x - fx * o, c.z - fz * o]]; }
const carR = c => c.C.wid / 2 + 0.05;

// ---------------------------------------------------------------- traffic routing
// node (i,j) is the corner of road i (x) and road j (z). Not every stretch exists, so cars only ever use hasRoad() ones
const nodePos = (i, j) => [roadX(i), roadZ(j)];
function laneEntry(c) { const [nx, nz] = nodePos(c.node[0], c.node[1]), D = DIRS[c.d], [rx, rz] = right(dirAng(c.d)); return [nx - D[0] * (ROAD / 2 + 2) + rx * LANE, nz - D[1] * (ROAD / 2 + 2) + rz * LANE]; }
function chooseTurn(c, toward) {
  const opts = [0, 1, 2, 3].filter(d2 => d2 !== (c.d + 2) % 4 && hasRoad(c.node[0], c.node[1], d2));
  if (!opts.length) return (c.d + 2) % 4;
  if (toward) {
    // the way with the fewest blocks left to drive; straight-line distance breaks ties
    const tn = nearestCorner(toward[0], toward[1]), H = hopsTo(tn[0], tn[1]);
    let best = opts[0], bd = 1e9;
    for (const d2 of opts) { const i = c.node[0] + DIRS[d2][0], j = c.node[1] + DIRS[d2][1], [px, pz] = nodePos(i, j), h = H[i + ',' + j], dd = (h == null ? 99 : h) * PITCH + dist(px, pz, toward[0], toward[1]) * 0.5; if (dd < bd) { bd = dd; best = d2; } }
    return best;
  }
  // traffic: mostly straight
  if (opts.includes(c.d) && Math.random() < 0.55) return c.d;
  return pick(opts);
}
// place a car in a lane on the edge leaving node (i,j) in direction d, s units along
export function laneSpot(i, j, d, s) {
  const [nx, nz] = nodePos(i, j), D = DIRS[d], [rx, rz] = right(dirAng(d));
  return [nx + D[0] * s + rx * LANE, nz + D[1] * s + rz * LANE];
}
function routeFrom(c) {
  // snap a car (anywhere) onto the closest stretch of road, heading roughly the way it faces
  const [fx, fz] = fwd(c.a);
  let best = null, bd = 1e9;
  for (const q of allSegs()) {
    if (q.kind !== 'road') continue;
    const d = segDist(q, c.x, c.z); if (d > bd + 12) continue;
    for (const d2 of q.t === 'v' ? [1, 3] : [0, 2]) { const k = d + (1 - (DIRS[d2][0] * fx + DIRS[d2][1] * fz)) * 6; if (k < bd) { bd = k; best = [q, d2]; } }
  }
  const [q, d] = best;
  c.d = d; c.node = d === 0 ? [q.i + 1, q.j] : d === 1 ? [q.i, q.j + 1] : [q.i, q.j];
  c.wp = laneEntry(c); c.turning = false;
}
// put a car on the road graph with an NPC at the wheel (mission vehicles like the armored truck)
export function driveTraffic(c) { routeFrom(c); c.driver = 'npc'; c.m.head.visible = true; c.ai = 'traffic'; }
function advanceRoute(c, toward) {
  if (!c.turning) {
    const d2 = chooseTurn(c, toward);
    const [nx, nz] = nodePos(c.node[0], c.node[1]), D = DIRS[d2], [rx, rz] = right(dirAng(d2));
    c.wp = [nx + D[0] * (ROAD / 2 + 2) + rx * LANE, nz + D[1] * (ROAD / 2 + 2) + rz * LANE];
    c.d = d2; c.turning = true;
  } else {
    c.node = [c.node[0] + DIRS[c.d][0], c.node[1] + DIRS[c.d][1]];
    c.wp = laneEntry(c); c.turning = false;
  }
}

// ---------------------------------------------------------------- spawning
let spawnT = 0;
function inView(x, z) {
  const cam = R.camera; const v = new THREE.Vector3(x, 1, z).project(cam);
  if (v.z > 1 || Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.2) return false;
  const [lx, lz] = lis(); return rayHit(cam.position.x, cam.position.z, x, z, 1.5) >= 0.98 || dist(x, z, lx, lz) < 60;
}
function spawnPoint(min, max, test) {
  const [lx, lz] = lis();
  for (let k = 0; k < 14; k++) {
    const p = test();
    if (!p) continue;
    const d = dist(p[0], p[1], lx, lz);
    if (d < min || d > max) continue;
    if (k < 10 && inView(p[0], p[1])) continue;
    return p;
  }
  return null;
}
// spawn near the player: the city is big now, so pick from what's around them
function nearLoops() { const [lx, lz] = lis(), r = T.spawnMax + 15; const l = CITY.loops.filter(L => dist2(clamp(lx, L[0][0], L[2][0]), clamp(lz, L[0][1], L[2][1]), lx, lz) < r * r); return l.length ? l : CITY.loops; }
function nearNode() { const [lx, lz] = lis(); return [clamp(Math.round((lx + HALFX) / PITCH) + irand(-3, 3), 0, NBX), clamp(Math.round((lz + HALFZ) / PITCH) + irand(-3, 3), 0, NBZ)]; }
function spawnPed() {
  const loop = pick(nearLoops());
  const li = irand(0, 3), a = loop[li], b = loop[(li + 1) % 4], k = Math.random();
  const p = spawnPoint(30, T.spawnMax, () => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
  if (!p) return;
  const ped = addPerson('ped', p[0], p[1], randomLook());
  ped.loop = loop; ped.li = (li + 1) % 4; ped.dir = 1;
  if (Math.random() < 0.5) { ped.dir = -1; ped.li = li; }
}
function spawnTraffic(type, cop) {
  let [i, j] = nearNode(), d = irand(0, 3);
  for (let k = 0; k < 8 && !hasRoad(i, j, d); k++) { [i, j] = nearNode(); d = irand(0, 3); }
  if (!hasRoad(i, j, d)) return null;
  const s = rand(ROAD / 2 + 4, PITCH - ROAD / 2 - 4);
  const p = spawnPoint(T.spawnMin, T.spawnMax + 20, () => laneSpot(i, j, d, s));
  if (!p) return null;
  for (const c of G.cars) if (dist2(c.x, c.z, p[0], p[1]) < 100) return null;
  const c = addCar(type || pick(TRAFFIC_TYPES), p[0], p[1], dirAng(d), { ai: 'traffic', driverLook: randomLook() });
  c.d = d; c.node = [i + DIRS[d][0], j + DIRS[d][1]]; c.wp = laneEntry(c); c.turning = false; c.driver = 'npc'; c.m.head.visible = true;
  c.v = 6;
  if (cop) { c.cop = true; c.patrol = true; }
  return c;
}
function spawnParked() {
  const [lx, lz] = lis();
  for (const s of CITY.parking) {
    if (s.car) { if (s.car.dead || G.cars.indexOf(s.car) < 0 || dist2(s.car.x, s.car.z, s.x, s.z) > 9) s.car = null; else continue; }
    const d = dist(s.x, s.z, lx, lz);
    if (d < 45 || d > 95 || s.cool > G.t) continue;
    if (G.cars.filter(c => c.ai === 'parked' && !c.lot).length >= T.parkedCount) return;
    if (inView(s.x, s.z)) continue;
    if (G.cars.some(c => dist2(c.x, c.z, s.x, s.z) < 25)) continue;
    s.car = addCar(pick(TRAFFIC_TYPES), s.x, s.z, s.a, { ai: 'parked' }); s.car.spot = s;
    return;
  }
}
// the mall's parking lot fills up and empties out with the hour. all = do it all at once (you were inside and couldn't see)
export function fillLot(all) {
  const M = CITY.places.mall; if (!M || !CITY.stalls.length) return;
  const h = G.save.clock || 8, open = mallOpen(h); if (CITY.mallSigns) { CITY.mallSigns[0].visible = open; CITY.mallSigns[1].visible = !open; }
  const [lx, lz] = all ? [M.x, M.z] : lis(); if (dist(lx, lz, M.x, M.z - 25) > 130) return;
  const want = mallCrowd(h)[1];
  // once you take one or it drives off, it isn't the lot's anymore
  for (const c of G.cars) if (c.lot && (c.dead || c.ai !== 'parked' || c === G.player.car || dist2(c.x, c.z, c.lot.x, c.lot.z) > 9)) c.lot = null;
  for (let k = 0; k < (all ? 30 : 1); k++) {
    const here = G.cars.filter(c => c.lot); if (here.length === want) return;
    if (here.length > want) { const c = here.find(c => all || (!inView(c.x, c.z) && dist(c.x, c.z, lx, lz) > 25)); if (!c) return; removeCar(c); continue; }
    const ok = CITY.stalls.filter(s => !(s.cool > G.t) && !G.cars.some(c => dist2(c.x, c.z, s.x, s.z) < 8) && (all || dist(s.x, s.z, lx, lz) > 100 || (dist(s.x, s.z, lx, lz) > 30 && !inView(s.x, s.z)))); if (!ok.length) return;
    const s = [pick(ok), pick(ok)].sort((a, b) => dist2(a.x, a.z, M.x, M.z) - dist2(b.x, b.z, M.x, M.z))[0];   // people like to park close to the door
    addCar(pick(TRAFFIC_TYPES), s.x, s.z, s.a, { ai: 'parked' }).lot = s;
  }
}
export function manageSpawns(dt) {
  if (G.inside) return;
  spawnT -= dt; if (spawnT > 0) return; spawnT = 0.35;
  const [lx, lz] = lis();
  // despawn far things
  for (let i = G.peds.length - 1; i >= 0; i--) {
    const p = G.peds[i]; if (p.mission || p.noDespawn || p.car) continue;
    const d = dist(p.x, p.z, lx, lz);
    if (d > T.despawn || (p.dead && p.deadT > 45 && d > 30)) removePerson(p);
  }
  for (let i = G.cars.length - 1; i >= 0; i--) {
    const c = G.cars[i]; if (c.mission || c.noDespawn || c === G.player.car) continue;
    const d = dist(c.x, c.z, lx, lz);
    if (d > T.despawn + 15 || (c.responder && c.leaving && d > 70 && !inView(c.x, c.z))) {
      for (const p of c.crew.slice()) if (!p.dead && p.car === c) removePerson(p);
      if (c.spot) c.spot.car = null;
      if (c.rival) G.rivalOut = false;
      removeCar(c);
    }
  }
  const walking = G.peds.filter(p => p.kind === 'ped' && !p.dead).length;
  if (walking < T.pedCount * (G.night ? 0.55 : 1)) spawnPed();
  const traffic = G.cars.filter(c => c.ai === 'traffic' && !c.patrol).length;
  if (traffic < T.trafficCount * (G.night ? 1 : 1.2)) spawnTraffic();   // busier by day; night is the old daytime level
  const patrol = G.cars.filter(c => c.patrol && !c.dead).length;
  // the rich side is watched closely; the warehouse district barely
  const hood = hoodAt(...lis()), patrolWant = T.patrolCount + (hood === 'hills' ? 2 : hood === 'docks' ? -1 : 0);
  if (patrol < patrolWant && !G.noPatrol && !(G.coverT > 0)) spawnTraffic('cruiser', true);
  spawnParked(); fillLot();
  heatSpawns();
}

// ---------------------------------------------------------------- Heat
export const HEAT = { seenT: 0, evade: 0, bustT: 0, rivalCool: 0, losT: 0, seen: false, lastLevel: 0, starFlash: 0 };
export const heatLevel = () => Math.floor(G.heat + 1e-6);
// anyone close enough to see or hear a silenced shot / a quiet kill
export function witnessed(x, z, except, r = 12) {
  return G.peds.some(p => p !== except && !p.dead && !p.car && p !== G.player && dist2(p.x, p.z, x, z) < r * r) ||
    G.cars.some(c => c.cop && !c.dead && c.driver && dist2(c.x, c.z, x, z) < r * r * 2.5);
}
export const silenced = wk => !!(G.save && G.save.silencer && !G.save.silOff && SILENCED[wk]);   // silOff = taken off, still owned
export function crime(type, x, z, extra = 0, quiet = null) {
  if (G.mission && G.mission.noHeat) return;
  if (G.onCrime) G.onCrime(type);   // XP + Street Cred (main.js)
  if (G.coverT > 0) { if (type !== 'killCop') return; endCover(true); }   // [RIVAL] is covering you
  if (quiet && !witnessed(x, z, quiet.except, quiet.r || 12)) return;   // silencer: nobody saw it, no heat
  let amt = (CRIME[type] || 0) + extra;
  const seen = G.peds.some(p => (p.kind === 'cop' || p.kind === 'rival') && !p.dead && dist2(p.x, p.z, x, z) < T.sight * T.sight) ||
    G.cars.some(c => c.cop && !c.dead && c.driver && dist2(c.x, c.z, x, z) < T.sight * T.sight * 0.6);
  if (seen && (amt > 0 || type === 'sale')) {
    // a cop saw it: at least one star, more for anything worse than gunfire or a sale
    amt = type === 'shots' || type === 'sale' ? Math.max(0.04, 1.01 - G.heat) : amt * 2 + 0.5;
    HEAT.seenT = 0; HEAT.evade = 0;
  }
  if (amt <= 0) return;
  const before = heatLevel();
  G.heat = Math.min(5, G.heat + amt);
  if (heatLevel() > before) { Snd.sfx('star'); HEAT.starFlash = 1.6; HEAT.evade = 0; }
}
export function setHeat(h) { if (G.coverT > 0 && h > G.heat) return; const b = heatLevel(); G.heat = clamp(h, 0, 5); if (heatLevel() > b) { Snd.sfx('star'); HEAT.starFlash = 1.6; } HEAT.evade = 0; }
function heatSpawns() {
  const lvl = heatLevel();
  const want = [0, 1, 2, 3, 4, 5][lvl];
  const responders = G.cars.filter(c => c.responder && !c.leaving && !c.dead && c.type === 'cruiser');
  // patrol cars that witness become responders
  if (lvl >= 1) for (const c of G.cars) if (c.patrol && !c.dead && c.driver && !c.responder) { const [lx, lz] = lis(); if (dist(c.x, c.z, lx, lz) < 110) { c.responder = true; c.ai = 'cop'; } }
  if (lvl >= 1 && responders.length < want && !G.noCops) {
    const c = spawnTraffic('cruiser', false);
    if (c) { c.responder = true; c.ai = 'cop'; c.lights = true; c.crew = []; c.driver = 'npc'; c.m.head.visible = true; }
  }
  if (lvl >= 3 && !G.rivalOut && G.t > HEAT.rivalCool && !G.noRival) spawnRival();
  if (lvl === 0) for (const c of G.cars) if (c.responder && !c.leaving) standDown(c);
}
export function spawnRival(near) {
  let c = null;
  if (near) {
    c = addCar('unmarked', near[0], near[1], near[2] || 0, { ai: 'cop' });
  } else {
    for (let k = 0; k < 6 && !c; k++) c = spawnTraffic('unmarked', false);
  }
  if (!c) return null;
  c.responder = true; c.ai = 'cop'; c.lights = true; c.rival = true; c.driver = 'npc'; c.m.head.visible = true; c.crew = [];
  G.rivalOut = true;
  toast(NAMES.rivalFull + ' IS ON YOU', '#ff4a5a');
  return c;
}
function standDown(c) {
  c.leaving = true; c.lights = false; c.ai = c.driver ? 'traffic' : c.ai;
  if (c.driver) routeFrom(c);
  for (const p of G.peds) if ((p.kind === 'cop' || p.kind === 'rival') && !p.dead && p.unit === c && p.state !== 'retreat') { p.state = 'return'; p.aggro = false; }
}
function updateHeat(dt) {
  const lvl = heatLevel(), pl = G.player;
  const [lx, lz] = lis();
  HEAT.starFlash = Math.max(0, HEAT.starFlash - dt);
  // does any cop see the player?
  HEAT.losT -= dt;
  if (HEAT.losT <= 0) {
    HEAT.losT = 0.25; HEAT.seen = false;
    for (const p of G.peds) if ((p.kind === 'cop' || p.kind === 'rival') && !p.dead && p.state !== 'return') { const d = dist(p.x, p.z, lx, lz); if (d < T.sight && rayHit(p.x, p.z, lx, lz, 1.5) >= 0.99) { HEAT.seen = true; break; } }
    if (!HEAT.seen) for (const c of G.cars) if (c.cop && c.driver && !c.dead && !c.leaving && c.responder) { const d = dist(c.x, c.z, lx, lz); if (d < T.sight && rayHit(c.x, c.z, lx, lz, 1.5) >= 0.99) { HEAT.seen = true; break; } }
  }
  if (G.heat > 0) {
    if (HEAT.seen && lvl >= 1) HEAT.evade = 0; else HEAT.evade += dt;
    const delay = lvl >= 1 ? 4 + lvl * 1.6 : 0;
    if (HEAT.evade > delay) {
      G.heat -= (lvl >= 1 ? 0.32 : 0.08) * dt * (G.save && G.save.path === 'informant' ? 1.3 : 1);
      if (lvl >= 1 && heatLevel() < lvl && G.heat < 1) G.heat = 0;   // the last star clears all the way
      if (G.heatFloor && G.heat < G.heatFloor) G.heat = G.heatFloor;
      if (G.heat <= 0) { G.heat = 0; toast('LOST THE HEAT', '#7dff8a'); onHeatCleared(); }
    }
  }
  if (G.heatFloor && G.heat < G.heatFloor) G.heat = G.heatFloor;
  // busted: a cop on foot right next to you (on foot) or boxing in your stopped car
  let near = false;
  if (lvl >= 1) for (const p of G.peds) if ((p.kind === 'cop' || p.kind === 'rival') && !p.dead && !p.car && p.state !== 'return' && p.knock <= 0) {
    const d = dist(p.x, p.z, lx, lz);
    if ((!pl.car && d < 1.5) || (pl.car && Math.abs(pl.car.v) < 1 && d < 3.2)) { near = true; break; }
  }
  if (near && pl.sinceShot > 1) HEAT.bustT += dt; else HEAT.bustT = Math.max(0, HEAT.bustT - dt * 2);
  if (HEAT.bustT > 1.5 && !pl.dead && G.onBusted) { HEAT.bustT = 0; G.onBusted(); }
  Snd.setSiren(lvl, clamp(1 - nearestCop() / 60, 0, 1));
  HEAT.lastLevel = lvl;
}
let heatCbs = [];
export function onHeatClear(fn) { heatCbs.push(fn); }
function onHeatCleared() { const l = heatCbs; heatCbs = []; for (const f of l) f(); if (G.onHeatClearedGlobal) G.onHeatClearedGlobal(); }
function nearestCop() { const [lx, lz] = lis(); let b = 999; for (const c of G.cars) if (c.responder && !c.leaving && !c.dead) b = Math.min(b, dist(c.x, c.z, lx, lz)); return b; }
// [RIVAL] has you covered for a while: no heat builds and the cops clear out of the area
export function startCover(sec) {
  clearHeat(); G.coverT = sec;
  for (const c of G.cars) if (c.cop && !c.dead) standDown(c);
  for (const p of G.peds) if (p.kind === 'cop' && !p.dead && !p.room) { p.state = 'return'; p.aggro = false; }
}
export function endCover(blown) {
  G.coverT = 0;
  if (blown) toast(NAMES.rival + ': "YOU KILLED A COP? I CAN\'T BURY THAT."', '#ff3a3a');
  else toast(NAMES.rival + '\'S COVER IS UP. WATCH YOURSELF', '#ffd23a');
  if (G.onCoverEnd) G.onCoverEnd();
}
export function clearHeat() {
  G.heat = 0; HEAT.evade = 0; HEAT.bustT = 0;
  for (const c of G.cars) if (c.responder) standDown(c);
  Snd.setSiren(0, 0);
}

// ---------------------------------------------------------------- shooting
// shooter: person (or the player). aim: {x,y,z} point. Returns what got hit.
const muz = new THREE.Vector3();
export function fire(shooter, wkey, ox, oy, oz, ax, ay, az, spreadMul = 1) {
  const W = WEAPONS[wkey];
  const isPlayer = shooter === G.player;
  // the flash and the streaks come out of the barrel (what gets hit is still worked out from ox, oy, oz)
  let bx = ox, by = oy, bz = oz; const gm = !shooter.car && shooter.m;
  if (gm && gm.gun.visible) {
    gm.shotAt = performance.now(); gm.root.position.set(shooter.x, shooter.y || 0, shooter.z); gm.root.rotation.y = shooter.a;
    if (isPlayer) setGun(gm, wkey, silenced(wkey)); else setGun(gm, wkey);
    animPerson(gm, shooter.ph || 0, clamp((shooter.spd || 0) / 4, 0, 1), 1, 0);   // gun up, even on the first shot
    if (muzzle(gm, muz)) { bx = muz.x; by = muz.y; bz = muz.z; }
  }
  const quiet = isPlayer && silenced(wkey);
  flash(bx, by, bz, quiet ? 0.28 : wkey === 'shotgun' ? 1.1 : wkey === 'smg' ? 0.6 : 0.75);
  if (isPlayer) G.player.quietT = quiet ? 0.6 : 0;   // a kill in the next moment counts as quiet
  // everyone's gun sounds like that gun; other shooters are just quieter with distance
  Snd.sfx(quiet ? 'silenced' : (W.snd || 'pistol'), isPlayer ? 1 : vol(ox, oz) * 0.9);
  let any = null;
  for (let k = 0; k < (W.pellets || 1); k++) {
    let a = Math.atan2(ax - ox, az - oz) + (Math.random() - 0.5) * W.spread * spreadMul;
    const flat = Math.hypot(ax - ox, az - oz) || 1;
    const pitch = Math.atan2(ay - oy, flat) + (Math.random() - 0.5) * W.spread * 0.5 * spreadMul;
    const range = W.range;
    const dx = Math.sin(a), dz = Math.cos(a);
    // nearest thing along the ray
    let bestT = range * rayHit(ox, oz, ox + dx * range, oz + dz * range, oy), hit = null;
    for (const p of G.peds) {
      if (p === shooter || p.dead || (p.car && p !== G.player)) continue;
      const px = p.x - ox, pz = p.z - oz, t = px * dx + pz * dz;
      if (t < 0 || t > bestT) continue;
      const lat = Math.abs(px * dz - pz * dx);
      const hy = oy + Math.tan(pitch) * t;
      if (lat < 0.42 && hy > -0.2 && hy < 2.1) { bestT = t; hit = p; }
    }
    // the player (for NPC shooters)
    const pl = G.player;
    if (!isPlayer && !pl.dead) {
      const tx = pl.car ? pl.car.x : pl.x, tz = pl.car ? pl.car.z : pl.z;
      const px = tx - ox, pz = tz - oz, t = px * dx + pz * dz;
      const lat = Math.abs(px * dz - pz * dx);
      if (t > 0 && t < bestT && lat < (pl.car ? 1.1 : 0.42)) { bestT = t; hit = pl; }
    }
    for (const c of G.cars) {
      if (c === shooter.car && !c.dead) continue;
      if (isPlayer && c === pl.car) continue;
      const px = c.x - ox, pz = c.z - oz, t = px * dx + pz * dz;
      if (t < 0 || t > bestT) continue;
      if (Math.abs(px * dz - pz * dx) < 1.0) { bestT = t; hit = c; }
    }
    // something breakable in the way (indoors). A shot aimed at somebody flies over a counter; one aimed at nothing hits it
    const pr = (G.inside || isPlayer) && G.propRay ? G.propRay(ox, oy, oz, dx, dz, pitch, bestT, isPlayer && !pl.target) : null;
    if (pr && !(hit && pr.t > bestT - 0.3)) { bestT = Math.max(0.1, pr.t); hit = null; const qx = ox + dx * bestT, qz = oz + dz * bestT; G.propHit(pr.p, W.dmg, qx, clamp(oy + Math.tan(pitch) * bestT, pr.p.y0 + 0.1, pr.p.y1), qz, shooter); any = pr.p; }
    const ex = ox + dx * bestT, ey = oy + Math.tan(pitch) * bestT, ez = oz + dz * bestT;
    if (k === 0 || Math.random() < 0.4) tracer(bx, by, bz, ex, ey, ez);
    if (hit === G.player) { hurtPlayer(shooter.kind === 'rival' ? 9 : shooter.kind === 'clerk' ? 4 : shooter.kind === 'guard' ? 7 : shooter.kind === 'gang' ? (wkey === 'smg' ? 4 : 7) : 6.5, shooter); any = hit; }
    else if (hit && hit.C) { damageCar(hit, W.dmg * 0.6, shooter); burst(ex, ey, ez, 'spark', 4); any = hit; }
    else if (hit) { hitPerson(hit, W.dmg, shooter, ex, ey, ez, a); any = hit; }
    else if (bestT < range * 0.999) burst(ex, ey, ez, 'spark', 3);
  }
  if (isPlayer) {
    // a silenced shot is only noticed up close (about 8 units from you)
    const loud = !quiet || witnessed(ox, oz, any && any.kind ? any : null, 8);
    if (loud) {
      if (G.inside) G.inside.panic = true;
      crime('shots', ox, oz);
      for (const p of G.peds) if (p.kind === 'ped' && !p.dead && dist2(p.x, p.z, ox, oz) < (quiet ? 64 : 900)) scare(p, ox, oz);
    }
  }
  return any;
}
export function hurtPlayer(d, from) {
  const pl = G.player; if (pl.dead || G.god) return;
  if (pl.car) { damageCar(pl.car, d * 1.4, from); d *= 0.25; }
  if (pl.armor > 0) { const a = Math.min(pl.armor, d); pl.armor -= a; d -= a; }   // armor takes the whole hit until it's gone
  pl.hp -= d; pl.hurtT = 0.3;
  if (Math.random() < 0.3) Snd.sfx('hurt');
  if (!pl.car) burst(pl.x, 1.3, pl.z, 'blood', G.gore === 'max' ? 4 : 1);
  if (pl.hp <= 0) { pl.hp = 0; if (G.onWasted) G.onWasted(); }
}
export function hitPerson(p, dmg, by, x, y, z, a) {
  if (p.dead || p.invuln) return;
  if (p.kind === 'rival') dmg *= 0.75;
  p.hp -= dmg;
  const gore = G.gore === 'max';
  burst(x != null ? x : p.x, y != null ? y : 1.2, z != null ? z : p.z, 'blood', gore ? 7 : 2, 1.2);
  Snd.sfx('hit', vol(p.x, p.z));
  const byPlayer = by === G.player;
  if (byPlayer && (p.kind === 'cop' || p.kind === 'rival')) crime('hitCop', p.x, p.z);
  if (p.kind === 'rival' && p.hp < p.hpMax * 0.2) { rivalFendedOff(p); return; }
  if (p.hp <= 0) killPerson(p, by, a);
  else if (p.room && (p.kind === 'clerk' || p.kind === 'customer' || p.kind === 'guard' || p.kind === 'owner')) { if (G.roomHit) G.roomHit(p, by); }
  else if (p.kind === 'debtor') { p.knock = 1.6; }
  else if (p.kind === 'ped' || p.kind === 'buyer') { scare(p, by ? by.x : p.x, by ? by.z : p.z); if (dmg < 15) { p.knock = 1.2; } }
  else if (p.kind === 'cop' || p.kind === 'gang') { p.state = 'fight'; p.aggro = true; }
}
export function killPerson(p, by, a) {
  if (p.dead || p.invuln) return;
  p.dead = true; p.hp = 0; p.deadT = 0; p.fallA = a != null ? a : rand(-3, 3);
  const gore = G.gore === 'max';
  burst(p.x, 1.0, p.z, 'blood', gore ? 16 : 3, 1.4);
  if (gore) setTimeout(() => bloodPool(p.x, p.z, rand(1.2, 1.9)), 350);
  Snd.sfx('splat', vol(p.x, p.z));
  if (Math.random() < 0.3) Snd.sfx('scream', vol(p.x, p.z) * 0.8);
  if (by === G.player) {
    G.stats.kills = (G.stats.kills || 0) + 1;
    const q = G.player.quietT > 0 ? { except: p, r: 12 } : null;   // silenced kill nobody saw: no stars
    if (p.kind === 'cop') crime('killCop', p.x, p.z, 0, q); else if (p.kind !== 'gang') crime('kill', p.x, p.z, 0, q);
    if (p.cash > 0 && p.kind !== 'cop') {
      // a clerk falls behind the counter: his cash lands on your side of it
      const I = G.inside, rm = I && I.rm;
      if (rm && p === I.clerk) dropCash(rm.ox + rm.register[0], rm.oz + rm.counter[3] + 0.9, p.cash);
      else dropCash(p.x, p.z, p.cash);
    }
    // anyone who was carrying drops their gun: a hot gun for your arsenal
    const gun = p.weapon || (p.kind === 'cop' || p.kind === 'rival' || p.kind === 'guard' ? 'pistol' : p.kind === 'clerk' && p.state === 'fight' ? 'shotgun' : null);
    if (gun && !p.unarmed && WEAPONS[gun] && gun !== 'fists') dropGun(p.x + rand(-0.5, 0.5), p.z + rand(-0.5, 0.5), gun);
  }
  for (const q of G.peds) if (q.kind === 'ped' && !q.dead && dist2(q.x, q.z, p.x, p.z) < 400) scare(q, p.x, p.z);
  if (p.onDeath) p.onDeath(p, by);
}
function rivalFendedOff(p) {
  p.hp = Math.max(1, p.hp); p.state = 'retreat'; p.knock = 2.2; p.fended = true;
  toast(NAMES.rival + ': "THIS ISN\'T OVER."', '#ff8a8a');
  HEAT.rivalCool = G.t + 60;
  G.heat = Math.max(0, G.heat - 1);
  if (p.onFended) p.onFended(p);
}
export function scare(p, x, z) {
  if (p.dead || p.state === 'handsup' || p.noFlee) return;
  p.state = 'flee'; p.flee = rand(6, 10); p.fx = x; p.fz = z;
}

// ---------------------------------------------------------------- cars: damage + explosions
// regular cars take a third of the damage. Cop cars and anything you're supposed to wreck for a job (c.soft) take all of it
const CAR_TOUGH = 3;
export function damageCar(c, d, by) {
  if (c.dead) return;
  if (!c.cop && !c.soft) d /= CAR_TOUGH;
  c.hp -= d;
  if (by === G.player && c.driver === 'npc' && c.ai === 'traffic') c.flee = 8;
  if (c.hp <= 0 && !c.burning) { c.hp = 0; c.burning = 3.2; c.burnBy = by; }
}
export function explode(x, z, by) {
  Snd.sfx('boom', Math.max(0.3, vol(x, z)));
  burst(x, 1, z, 'fire', 26, 1.5); burst(x, 1, z, 'smoke', 14, 1); burst(x, 1, z, 'debris', 14, 2);
  G.shake = Math.max(G.shake || 0, clamp(1 - dist(x, z, ...lis()) / 50, 0, 1) * 0.8);
  for (const p of G.peds) if (!p.dead && !p.car && dist2(p.x, p.z, x, z) < 36) { if (p.kind === 'rival') hitPerson(p, 80, by); else killPerson(p, by, angTo(x, z, p.x, p.z)); }
  const pl = G.player;
  if (!pl.dead) { const [lx, lz] = lis(); const d = dist(lx, lz, x, z); if (d < 6) hurtPlayer(pl.car ? 60 : 90 * (1 - d / 7), by); }
  for (const c of G.cars) if (!c.dead && dist2(c.x, c.z, x, z) < 49) damageCar(c, 60, by);
  if (by === G.player) crime('explode', x, z);
}
function carDies(c) {
  c.dead = true; c.v = 0; c.burning = 0; burnCar(c);
  if (c.rec && G.onCarLost) G.onCarLost(c);   // one of your garage cars: it goes back to a garage
  explode(c.x, c.z, c.burnBy);
  if (c.m.bar) { c.m.bar.red.color.setHex(0x111111); c.m.bar.blue.color.setHex(0x111111); }
  c.m.head.visible = false; c.m.hl.visible = false;
  if (c === G.player.car) { /* the player gets thrown out — handled in player.js */ G.player.ejectFromDead = true; }
  if (c.driver === 'npc') { c.driver = null; }
  c.deadT = 0;
}

// ---------------------------------------------------------------- pickups (cash, envelopes)
// a strapped stack of bills, or an envelope with the money sticking out. Made on first use
let pickGeo = null, envGeo = null, pickMat = null;
function cashMesh(env) {
  if (!pickMat) {
    pickMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x24301c });
    const b = new MB(); for (let i = 0; i < 4; i++) b.round(-0.25 + (i % 2) * 0.012, -0.08 + i * 0.045, -0.13, 0.25 + (i % 2) * 0.012, -0.04 + i * 0.045, 0.13, 0.012, i % 2 ? '#58b45c' : '#4aa452'); b.box(-0.05, -0.085, -0.135, 0.06, 0.105, 0.135, '#f4ecd0'); b.box(-0.2, 0.1, -0.09, -0.07, 0.104, 0.09, '#cfeac4'); b.box(0.08, 0.1, -0.09, 0.22, 0.104, 0.09, '#cfeac4'); pickGeo = b.geo();
    const e = new MB(); e.round(-0.25, -0.05, -0.15, 0.25, 0.05, 0.15, 0.02, '#e8d8b0'); e.box(-0.18, -0.02, 0.13, 0.18, 0.03, 0.2, '#58b45c'); e.box(-0.22, 0.05, 0.02, 0.22, 0.055, 0.14, '#d4c090'); envGeo = e.geo();
  }
  return new THREE.Mesh(env ? envGeo : pickGeo, pickMat);
}
export function dropCash(x, z, amt, opt = {}) {
  const m = cashMesh(opt.env); m.position.set(x, 0.4, z); R.scene.add(m);
  const p = { x, z, amt, m, t: 0, env: !!opt.env, onPick: opt.onPick || null, label: opt.label || null };
  G.pickups.push(p); return p;
}
// a dropped gun: walk over it to put it in your arsenal (up to ARSENAL_MAX). Hot guns can't be fired;
// sell them to the fence (or your pawn shop), or pay the fence to clean one into a gun you own.
let gunMat = null;
const GROUND = { pistol: [1.9, 0.07], smg: [1.45, 0.09], shotgun: [1.1, 0.2] };   // drawn bigger than life so you can spot it; where its middle is
function gunOnGround(type) {
  if (!gunMat) gunMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a2a2e });
  const g = new THREE.Group(), [k, mid] = GROUND[type] || GROUND.pistol; g.scale.setScalar(k);
  for (const n of type === 'shotgun' ? ['shotgun', 'pump'] : [GROUND[type] ? type : 'pistol']) { const m = new THREE.Mesh(gunGeo(n), gunMat); m.position.z = -mid; g.add(m); }
  return g;
}
export function dropGun(x, z, type) {
  const m = gunOnGround(type); m.position.set(x, 0.4, z); R.scene.add(m);
  const p = { x, z, amt: 0, m, t: 0, gun: type,
    take: () => {
      const a = G.save.arsenal = G.save.arsenal || [];
      if (a.length >= ARSENAL_MAX) { if (!p.warned) { toast('YOUR ARSENAL IS FULL (' + ARSENAL_MAX + '). SELL SOME TO THE FENCE', '#ff6a6a'); p.warned = true; } return false; }
      a.push({ type }); toast('PICKED UP A HOT ' + WEAPONS[type].name + ' (ARSENAL ' + a.length + '/' + ARSENAL_MAX + ')', '#ffd23a'); return true;
    } };
  G.pickups.push(p); return p;
}
function updatePickups(dt) {
  const pl = G.player; const [lx, lz] = lis();
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i]; p.t += dt;
    p.m.rotation.y += dt * 3; p.m.position.y = 0.45 + Math.sin(p.t * 4) * 0.12;
    if (!pl.dead && dist2(p.x, p.z, lx, lz) < (pl.car ? 6 : 1.6)) {
      if (p.take) { if (pl.car || !p.take(p)) continue; }   // guns: on foot only, and only with room in the arsenal
      else p.warned = false;
      if (p.amt > 0) { G.save.cash += p.amt; toast('+' + '$' + p.amt, '#7dff8a'); }
      if (p.label) toast(p.label, '#ffd23a');
      Snd.sfx('cash');
      R.scene.remove(p.m); G.pickups.splice(i, 1);
      if (p.onPick) p.onPick(p);
    } else if (p.t > (p.gun ? 120 : 60) && !p.onPick) { R.scene.remove(p.m); G.pickups.splice(i, 1); }
    else if (p.warned && dist2(p.x, p.z, lx, lz) > 9) p.warned = false;
  }
}
export function clearPickups() { for (const p of G.pickups) R.scene.remove(p.m); G.pickups.length = 0; }

// ---------------------------------------------------------------- per-frame update of everyone but the player
// ---- alarms (Elijah's recordings, looping)
// A building alarm rings while you're in that building, then fades with distance once you're out (gone after a minute).
export function buildingAlarm(place) {
  const P = place || (G.inside && G.inside.place); if (!P) return;
  if (!Snd.loopOn('bellalarm')) { Snd.sfx('alarm'); return; }   // recording not loaded yet: the old beep
  G.alarmB = { P, out: 0 };
}
// a car alarm loops from the car for about 20 seconds
export function carAlarm(c) {
  if (!Snd.loopOn('caralarm')) { Snd.sfx('alarm'); return; }
  G.alarmC = { c, t: 20 };
}
function updateAlarms(dt) {
  const B = G.alarmB;
  if (B) {
    const here = G.inside && G.inside.place === B.P;
    if (!here) B.out += dt;
    const [lx, lz] = lis(), k = here ? 1 : G.inside ? 0 : clamp(1 - dist(B.P.x, B.P.z, lx, lz) / 110, 0, 1);
    if (!here && (B.out > 60 || (k <= 0 && B.out > 2))) { Snd.loopOff('bellalarm'); G.alarmB = null; }
    else Snd.loopVol('bellalarm', 0.3 * k);
  }
  const C = G.alarmC;
  if (C) {
    C.t -= dt;
    const [lx, lz] = lis(), k = G.inside ? 0 : clamp(1 - dist(C.c.x, C.c.z, lx, lz) / 90, 0, 1);
    if (C.t <= 0 || C.c.dead || (k <= 0 && C.t < 18)) { Snd.loopOff('caralarm'); G.alarmC = null; }
    else Snd.loopVol('caralarm', 0.28 * k);
  }
}
export function stopAlarms() { Snd.loopOff('bellalarm'); Snd.loopOff('caralarm'); G.alarmB = null; G.alarmC = null; }
export function updateWorld(dt) {
  updateAlarms(dt);
  // inside a store the city waits: only the people in the room move
  if (G.inside) { for (const p of G.peds.slice()) if (p.room) updatePerson(p, dt); }
  else {
    for (const p of G.peds.slice()) updatePerson(p, dt);
    for (const c of G.cars.slice()) updateCar(c, dt);
    collideCars();
  }
  updatePickups(dt);
  updateHeat(dt);
}

// ---- people
// People can't walk through cars. A car that's standing still is a box: pick the corner that gets you around it soonest
const CAR_PAD = 0.38;
const boxOf = (c, pad) => { const [fx, fz] = fwd(c.a); return { fx, fz, l: c.C.len / 2 + pad, w: c.C.wid / 2 + pad }; };
const toBox = (c, B, x, z) => { const px = x - c.x, pz = z - c.z; return [px * B.fx + pz * B.fz, px * B.fz - pz * B.fx]; };   // [along the car, across it]
function crosses(c, B, x0, z0, x1, z1) {
  const [a0, b0] = toBox(c, B, x0, z0), [a1, b1] = toBox(c, B, x1, z1); let t0 = 0, t1 = 1;
  for (const [o, d, h] of [[a0, a1 - a0, B.l], [b0, b1 - b0, B.w]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) >= h) return false; continue; } let p = (-h - o) / d, q = (h - o) / d; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); }
  return t1 - t0 > 0.001;
}
const blocksPeople = (c, p) => Math.abs(c.v) < 1.5 && p.unit !== c && dist2(c.x, c.z, p.x, p.z) < 64;
function aroundCars(p, tx, tz, speed, dt) {
  const far = dist(p.x, p.z, tx, tz), k = Math.min(1, 5 / (far || 1)), nx = p.x + (tx - p.x) * k, nz = p.z + (tz - p.z) * k;
  if (p.det) { p.det.t -= dt; if (p.det.t <= 0) p.noWay = { c: p.det.c, k: p.det.k, t: G.t + 8 };   // couldn't get there: try another corner next
    if (p.det.t <= 0 || Math.abs(p.det.c.v) > 1.5 || dist2(p.x, p.z, p.det.x, p.det.z) < 0.09 || !crosses(p.det.c, boxOf(p.det.c, CAR_PAD), p.x, p.z, nx, nz)) p.det = null; else return [p.det.x, p.det.z]; }
  for (const c of G.cars) {
    if (!blocksPeople(c, p)) continue;
    const B = boxOf(c, CAR_PAD), [ta, tb] = toBox(c, B, tx, tz); if (Math.abs(ta) < B.l && Math.abs(tb) < B.w) continue;   // headed for the car itself
    if (!crosses(c, B, p.x, p.z, nx, nz)) continue;
    const C2 = boxOf(c, CAR_PAD + 0.22), In2 = boxOf(c, CAR_PAD - 0.06); let best = null, bd = 1e9;
    for (const s of [1, -1]) for (const q of [1, -1]) {
      const x = c.x + C2.fx * C2.l * s + C2.fz * C2.w * q, z = c.z + C2.fz * C2.l * s - C2.fx * C2.w * q; if (crosses(c, In2, p.x, p.z, x, z)) continue;
      const d = dist(p.x, p.z, x, z); if (d < 0.25) continue;
      const k2 = s + ',' + q, cost = (p.noWay && p.noWay.c === c && p.noWay.k === k2 && G.t < p.noWay.t ? 40 : 0) + d + dist(x, z, tx, tz) + (crosses(c, In2, x, z, tx, tz) ? 3 : 0) + (pushOut(x, z, 0.3).hit ? 30 : 0); if (cost < bd) { bd = cost; best = [x, z, k2]; }
    }
    if (best) { p.det = { x: best[0], z: best[1], t: 1 + dist(p.x, p.z, best[0], best[1]) / speed * 1.5, c, k: best[2] }; return best; }
  }
  return [tx, tz];
}
function walkTo(p, tx, tz, speed, dt) {
  if (!p.room) { [tx, tz] = viaGate(p.x, p.z, tx, tz); [tx, tz] = aroundCars(p, tx, tz, speed, dt); }
  if (p.room && G.navTo) [tx, tz] = G.navTo(p.x, p.z, tx, tz);   // around walls and furniture in houses
  const a = angTo(p.x, p.z, tx, tz);
  p.a += angWrap(a - p.a) * Math.min(1, dt * 10);
  p.spd = speed;
  const [fx, fz] = fwd(p.a);
  movePerson(p, fx * speed * dt, fz * speed * dt);
}
function movePerson(p, dx, dz) {
  let x = p.x + dx, z = p.z + dz;
  if (!p.room) for (const c of G.cars) {   // and nobody ends up inside one
    if (!blocksPeople(c, p)) continue;
    const B = boxOf(c, CAR_PAD - 0.08), [a, b] = toBox(c, B, x, z), da = B.l - Math.abs(a), db = B.w - Math.abs(b); if (da <= 0 || db <= 0) continue;
    if (da < db) { const k = da * (a < 0 ? -1 : 1); x += B.fx * k; z += B.fz * k; } else { const k = db * (b < 0 ? -1 : 1); x += B.fz * k; z -= B.fx * k; }
  }
  const r = pushOut(x, z, 0.35);
  p.x = r.x; p.z = r.z; return r.hit;
}
function updatePerson(p, dt) {
  const m = p.m;
  if (p.car) { m.root.visible = false; return; }
  m.root.visible = true;
  if (p.dead) {
    p.deadT += dt;
    const k = Math.min(1, p.deadT * 3.5);
    m.body.rotation.x = -Math.PI / 2 * k; m.body.position.y = 0.15 * k;
    m.root.rotation.y = p.fallA != null ? p.fallA + Math.PI : p.a;
    if (p.deadT < 0.4) { const [bx, bz] = fwd(p.fallA || 0); p.x += bx * dt * 2; p.z += bz * dt * 2; }
    m.root.position.set(p.x, groundY(p.x, p.z), p.z);
    m.shadow.visible = false;
    return;
  }
  p.t += dt; p.punch = Math.max(0, p.punch - dt * 2.5);
  if (p.state === 'sleep' && !(p.knock > 0)) {   // flat on the bed, breathing
    m.body.rotation.x = -Math.PI / 2; m.body.position.y = 0.15 + Math.sin(p.t * 1.6) * 0.015; m.shadow.visible = false;
    m.root.position.set(p.x, p.bedY || 0.5, p.z); m.root.rotation.y = p.a; return;
  }
  if (p.kind === 'owner') m.shadow.visible = true;
  if (p.knock > 0) {
    // fall over fast, lie there, get up in the last 0.3s
    p.knock -= dt; p.knockT = (p.knockT || 0) + dt;
    const k = Math.min(1, p.knockT * 5) * Math.min(1, Math.max(0, p.knock) / 0.3);
    m.body.rotation.x = -Math.PI / 2 * k; m.body.position.y = 0.15 * k;
    if (p.knock <= 0) { p.knockT = 0; m.body.rotation.x = 0; m.body.position.y = 0; if (p.kind === 'ped') scare(p, G.player.x, G.player.z); }
    m.root.position.set(p.x, groundY(p.x, p.z), p.z); m.root.rotation.y = p.a;
    return;
  }
  p.spd = 0; p.aim = 0;
  const pl = G.player;
  if (p.kind === 'ped' || p.kind === 'buyer' || p.kind === 'debtor' || p.kind === 'npc') updatePed(p, dt);
  else if (p.kind === 'cop' || p.kind === 'rival') updateCop(p, dt);
  else if (p.kind === 'gang') updateGang(p, dt);
  else if (p.room && G.roomAI) G.roomAI(p, dt);   // clerk, customers, guards (interior.js)
  // don't walk through the player
  if (!pl.car && !pl.dead) { const d2p = dist2(p.x, p.z, pl.x, pl.z); if (d2p < 0.49 && d2p > 0.0001) { const d = Math.sqrt(d2p), k = (0.7 - d) / d * 0.5; p.x += (p.x - pl.x) * k; p.z += (p.z - pl.z) * k; } }
  p.y = groundY(p.x, p.z);
  if (m.gun.visible) setGun(m, p.weapon || 'pistol');
  if (p.state === 'march') { p.ph += dt * 7; animPerson(m, p.ph, clamp(p.spd / 4, 0, 1), 0, 0); m.armL.rotation.set(Math.PI * 0.95, 0, -0.2); m.armR.rotation.set(Math.PI * 0.95, 0, 0.2); if (m.elL) m.elL.rotation.x = m.elR.rotation.x = 0; }   // walking with his hands up
  else if (p.state === 'handsup') setHandsUp(m);
  else if (p.state === 'cower') crouch(m);
  else { p.ph += dt * (p.spd > 3 ? 11 : 7); animPerson(m, p.ph, clamp(p.spd / 4, 0, 1), p.aim, p.punch); }
  m.root.position.set(p.x, p.y, p.z); m.root.rotation.y = p.a;
}
function updatePed(p, dt) {
  if (p.state === 'handsup') { p.t2 = (p.t2 || 0) - dt; if (p.t2 <= 0) { p.state = 'walk'; scare(p, G.player.x, G.player.z); } return; }   // hands down, then they run
  if (p.state === 'flee') {
    p.flee -= dt;
    const a = angTo(p.fx, p.fz, p.x, p.z) + Math.sin(p.t * 2) * 0.4;
    const [fx, fz] = fwd(a);
    walkTo(p, p.x + fx * 4, p.z + fz * 4, 5.2, dt);
    if (p.flee <= 0) { p.state = p.home ? 'stand' : 'walk'; if (!p.loop) p.loop = nearestLoop(p.x, p.z); }
    return;
  }
  if (p.state === 'stand' || p.kind === 'buyer' || p.kind === 'debtor' || p.kind === 'npc') {
    if (p.home && dist2(p.x, p.z, p.home[0], p.home[1]) > 1) walkTo(p, p.home[0], p.home[1], p.homeSpd || 1.6, dt);
    else if (p.faceP) p.a += angWrap(angTo(p.x, p.z, G.player.x, G.player.z) - p.a) * Math.min(1, dt * 4);
    return;
  }
  // walk the sidewalk loop
  if (!p.loop) p.loop = nearestLoop(p.x, p.z);
  const tgt = p.loop[p.li];
  if (dist2(p.x, p.z, tgt[0], tgt[1]) < 0.8) { p.li = (p.li + p.dir + 4) % 4; if (Math.random() < 0.1) p.dir *= -1; }
  walkTo(p, tgt[0], tgt[1], p.walkSpd || (p.walkSpd = rand(1.2, 1.8)), dt);
}
function nearestLoop(x, z) { let b = CITY.loops[0], bd = 1e9; for (const l of CITY.loops) { const d = Math.abs(dist(clamp(x, l[0][0], l[2][0]), clamp(z, l[0][1], l[2][1]), x, z)) * 4 + dist((l[0][0] + l[2][0]) / 2, (l[0][1] + l[2][1]) / 2, x, z) * 0.01; if (d < bd) { bd = d; b = l; } } return b; }

// cops on foot: chase, bust at 1 star, shoot from 2 stars; go back to the car when the player drives off
function updateCop(p, dt) {
  const pl = G.player, lvl = heatLevel();
  const [tx, tz] = lis();
  const d = dist(p.x, p.z, tx, tz);
  if (p.state === 'retreat') {
    // the rival limps back to his car and leaves
    const c = p.unit;
    if (c && !c.dead && G.cars.includes(c)) { walkTo(p, c.x, c.z, 3, dt); if (dist2(p.x, p.z, c.x, c.z) < 6) { enterAsCrew(p, c); c.leaving = true; c.lights = false; c.ai = 'traffic'; routeFrom(c); G.rivalOut = false; } }
    else { walkTo(p, p.x + (p.x - tx), p.z + (p.z - tz), 3, dt); if (d > 50) { removePerson(p); G.rivalOut = false; } }
    return;
  }
  if (p.room && lvl === 0) { p.spd = 0; return; }   // cops who came into a store just stand down
  if (p.state === 'return' || (lvl === 0 && !p.aggro && !p.mission)) {
    const c = p.unit;
    if (c && !c.dead && G.cars.includes(c)) {
      walkTo(p, c.x, c.z, 2.2, dt);
      if (dist2(p.x, p.z, c.x, c.z) < 6) { enterAsCrew(p, c); if (!c.crew.some(q => !q.dead && !q.car)) { c.leaving = true; c.lights = false; c.ai = 'traffic'; c.dumped = false; routeFrom(c); if (c.rival) G.rivalOut = false; } }
    }
    else if (d > 60) { removePerson(p); if (p.kind === 'rival') G.rivalOut = false; }
    else updatePed(p, dt);
    if (p.kind === 'rival' && d > 60 && !p.mission) { G.rivalOut = false; }
    return;
  }
  // player drove away: get back in the car and chase
  if (pl.car && d > 18 && p.unit && !p.unit.dead && G.cars.includes(p.unit) && !p.mission) {
    walkTo(p, p.unit.x, p.unit.z, 6, dt);
    if (dist2(p.x, p.z, p.unit.x, p.unit.z) < 6) { enterAsCrew(p, p.unit); p.unit.ai = 'cop'; }
    return;
  }
  const shootLvl = p.kind === 'rival' || p.aggro || lvl >= 2 || p.mission;
  const los = d < 40 && rayHit(p.x, p.z, tx, tz, 1.4) >= 0.99;
  if (shootLvl && los && d < (p.kind === 'rival' ? 24 : 18) && !pl.dead) {
    // keep a distance and shoot
    p.a += angWrap(angTo(p.x, p.z, tx, tz) - p.a) * Math.min(1, dt * 8);
    p.aim = 1;
    if (d > 10) walkTo(p, tx, tz, 2.4, dt);
    else if (d < 5) { const [fx, fz] = fwd(p.a); movePerson(p, -fx * 2 * dt, -fz * 2 * dt); p.spd = 2; }
    else { const [rx, rz] = right(p.a); const s = Math.sin(p.t * 0.9 + p.ph) > 0 ? 1 : -1; movePerson(p, rx * s * 1.8 * dt, rz * s * 1.8 * dt); p.spd = 1.8; }
    p.a = angTo(p.x, p.z, tx, tz);
    p.shootT -= dt;
    if (p.shootT <= 0) {
      p.shootT = p.kind === 'rival' ? rand(0.6, 1.0) : rand(1.0, 1.7);
      const [fx, fz] = fwd(p.a);
      const acc = (p.kind === 'rival' ? 2.0 : 3.4) + d * 0.08 + (G.player.car ? 0 : clamp(Math.hypot(G.player.vx || 0, G.player.vz || 0), 0, 6) * 0.35);
      fire(p, 'pistol', p.x + fx * 0.5, 1.35, p.z + fz * 0.5, tx, pl.car ? 0.9 : 1.1, tz, acc);
    }
    return;
  }
  // close in (bust at 1 star)
  walkTo(p, tx, tz, p.kind === 'rival' ? 5.6 : 5.2, dt);
  if (d < 1.4) p.spd = 0;
}
function enterAsCrew(p, c) { p.car = c; p.m.root.visible = false; if (!c.crew.includes(p)) c.crew.push(p); if (!c.driver) { c.driver = 'npc'; c.m.head.visible = true; } }
function exitCrew(c) {
  const [rx, rz] = right(c.a);
  c.crew.forEach((p, i) => {
    if (p.car !== c) return;
    const s = i % 2 ? 1 : -1;
    const r = pushOut(c.x + rx * s * 1.7, c.z + rz * s * 1.7, 0.35);
    p.x = r.x; p.z = r.z; p.car = null; p.state = 'chase'; p.m.root.visible = true;
  });
}
// gang members (missions): hold ground and shoot when they can see you
// throw a bottle: guards on watch within 20 units go check out the noise for about 8 seconds
export function lure(x, z) {
  Snd.sfx('glass', Math.max(0.4, vol(x, z))); burst(x, 0.3, z, 'debris', 8, 0.8);
  let n = 0;
  for (const p of G.peds) if (!p.dead && !p.aggro && !p.hostile && (p.sentry || (p.room && p.kind === 'guard')) && dist2(p.x, p.z, x, z) < 400) { p.lureTo = [x + rand(-1, 1), z + rand(-1, 1)]; p.lureT = 8; n++; }
  return n;
}
function sentryLook(p, tx, tz, d) {
  const ahead = Math.abs(angWrap(angTo(p.x, p.z, tx, tz) - p.a)) < 0.9;
  return d < 3.5 || (d < 12 && ahead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99);
}
function updateGang(p, dt) {
  const pl = G.player; const [tx, tz] = lis();
  const d = dist(p.x, p.z, tx, tz);
  if (!p.aggro && p.blind) { p.spd = 0; return; }   // WRONG HOUSE: they look up when the job says so
  if (!p.aggro && p.sentry) {
    // guards on watch: they see what's in front of them, and a bottle pulls them away from their post
    if (sentryLook(p, tx, tz, d) && !pl.dead) { p.aggro = true; for (const q of p.group || []) if (!q.dead) q.aggro = true; if (p.onSpot) p.onSpot(p); }
    else if (p.lureT > 0) { p.lureT -= dt; if (dist2(p.x, p.z, p.lureTo[0], p.lureTo[1]) > 1) walkTo(p, p.lureTo[0], p.lureTo[1], 1.6, dt); else { p.spd = 0; p.a += dt * 1.2; } }
    else if (p.home && dist2(p.x, p.z, p.home[0], p.home[1]) > 1) walkTo(p, p.home[0], p.home[1], 1.4, dt);
    else { p.spd = 0; p.a = (p.homeA != null ? p.homeA : p.a) + Math.sin(G.t * 0.5 + p.ph) * 0.9; }
    return;
  }
  if (!p.aggro) { if (d < 16 || p.state === 'fight') p.aggro = true; else { if (p.home) p.a += angWrap(angTo(p.x, p.z, tx, tz) - p.a) * dt; return; } }
  const los = d < 38 && rayHit(p.x, p.z, tx, tz, 1.4) >= 0.99;
  if (los && !pl.dead) {
    p.a = angTo(p.x, p.z, tx, tz); p.aim = 1;
    if (d > 14) walkTo(p, tx, tz, 3.5, dt);
    else { const [rx, rz] = right(p.a); const s = Math.sin(p.t * 0.7 + p.ph) > 0 ? 1 : -1; movePerson(p, rx * s * 2.2 * dt, rz * s * 2.2 * dt); p.spd = 2.2; }
    p.shootT -= dt;
    if (p.shootT <= 0) { p.shootT = rand(0.7, 1.3); const [fx, fz] = fwd(p.a); fire(p, p.weapon || 'pistol', p.x + fx * 0.5, 1.35, p.z + fz * 0.5, tx, 1.1, tz, 2.4 + d * 0.05); }
  } else walkTo(p, tx, tz, 4.5, dt);
}

// ---- cars
function drive(c, steer, target, dt, gas = 1) {
  const C = c.C;
  const accel = c.v < target ? C.acc * gas : -C.acc * 1.6;
  c.v += accel * dt;
  if (accel < 0 && c.v < target) c.v = target;
  if (accel > 0 && c.v > target) c.v = target;
  c.steer += (steer - c.steer) * Math.min(1, dt * 6);
  const turn = 1.9 * clamp(Math.abs(c.v) / 6, 0, 1) * Math.sign(c.v);
  c.a = angWrap(c.a + c.steer * turn * dt);
}
export function moveCar(c, dt) {
  const [fx, fz] = fwd(c.a);
  let nx = c.x + fx * c.v * dt, nz = c.z + fz * c.v * dt;
  // building collisions: circles at the front, the back and the middle (so a lamp post can't slip in between)
  const o = c.C.len / 2 - c.C.wid / 2, r = carR(c);
  let hit = false, nnx = 0, nnz = 0;
  for (const s of [1, -1, 0]) {
    const cx = nx + fx * o * s, cz = nz + fz * o * s;
    const q = pushOut(cx, cz, r);
    if (q.hit) { nx += q.x - cx; nz += q.z - cz; hit = true; nnx += q.nx; nnz += q.nz; }
  }
  c.x = nx; c.z = nz;
  if (hit) {
    const imp = Math.abs(c.v);
    // how head-on was it?
    const n = Math.hypot(nnx, nnz) || 1, dot = -(fx * nnx + fz * nnz) / n * Math.sign(c.v || 1);
    if (dot > 0.35) {
      if (imp > 6) { damageCar(c, (imp - 5) * 2.2, c === G.player.car ? G.player : null); Snd.sfx(imp > 12 ? 'crash' : 'bump', vol(c.x, c.z)); burst(c.x + fx * c.C.len / 2, 0.8, c.z + fz * c.C.len / 2, 'debris', imp > 12 ? 8 : 3, 1, c.color); if (c === G.player.car) G.shake = Math.max(G.shake || 0, Math.min(0.6, imp / 30)); }
      c.v *= -0.2;
    } else c.v *= 0.97;
  }
}
function updateCar(c, dt) {
  const m = c.m, pl = G.player;
  c.stillT = Math.abs(c.v) < 0.5 ? (c.stillT || 0) + dt : 0;
  if (c.dead) { c.deadT += dt; if (c.deadT < 6 && Math.random() < dt * 6) burst(c.x, 1.2, c.z, 'smoke', 1); m.root.position.set(c.x, 0, c.z); return; }
  if (c.burning > 0) {
    c.burning -= dt;
    if (Math.random() < dt * 30) burst(c.x + rand(-0.6, 0.6), 1.1, c.z + rand(-0.6, 0.6), 'fire', 1);
    if (c.driver === 'npc' && c !== pl.car) { ejectDriver(c, true); }
    if (c.burning <= 0) { carDies(c); return; }
  } else if (c.hp < c.hpMax * 0.35) { c.smokeT -= dt; if (c.smokeT <= 0) { c.smokeT = 0.12; const [fx, fz] = fwd(c.a); burst(c.x + fx * c.C.len * 0.4, 1.0, c.z + fz * c.C.len * 0.4, 'smoke', 1); } }
  if (c !== pl.car) {
    if (c.ai === 'traffic' && c.driver) aiTraffic(c, dt);
    else if (c.ai === 'cop' && c.driver) aiCop(c, dt);
    else if (c.ai === 'script' && c.driver) { if (c.script) c.script(c, dt); }
    else { c.v *= Math.max(0, 1 - dt * 2.5); if (Math.abs(c.v) < 0.05) c.v = 0; }
    if (c.v !== 0) moveCar(c, dt);
  }
  // hitting people
  if (Math.abs(c.v) > 0.5) {
    const circles = carCircles(c);
    for (const p of G.peds) {
      if (p.dead || p.car || p.knock > 0.6 || p.invuln) continue;
      for (const [cx, cz] of circles) {
        const d2 = dist2(p.x, p.z, cx, cz), rr = carR(c) + 0.35;
        if (d2 < rr * rr) {
          const sp = Math.abs(c.v);
          if (sp > 4) {
            const by = c === pl.car ? pl : null;
            const dmg = sp * 7;
            if (p.kind === 'rival') { hitPerson(p, dmg * 0.5, by); p.knock = 1.5; }
            else { p.hp -= dmg; if (p.hp <= 0) { killPerson(p, by, c.a); if (by) crime('hitrun', p.x, p.z); } else { p.knock = 1.6; burst(p.x, 1, p.z, 'blood', G.gore === 'max' ? 5 : 1); if (by && (p.kind === 'cop')) crime('hitCop', p.x, p.z); } }
            Snd.sfx('bump', vol(p.x, p.z));
            const [fx, fz] = fwd(c.a); p.x += fx * 1.2; p.z += fz * 1.2;
            c.v *= 0.85;
            if (c === pl.car) G.shake = Math.max(G.shake || 0, 0.15);
          } else {
            const d = Math.sqrt(d2) || 0.01, k = (rr - d) / d; p.x += (p.x - cx) * k; p.z += (p.z - cz) * k;
            if (p.kind === 'ped' && c === pl.car) scare(p, cx, cz);
          }
          break;
        }
      }
    }
  }
  m.root.position.set(c.x, 0, c.z); m.root.rotation.y = c.a;
  if (c.m.bar) {
    const on = (c.lights || (c.responder && !c.leaving)) && !c.dead;
    const ph = Math.floor(G.t * 6) % 2;
    c.m.bar.red.color.setHex(on && ph ? 0xff2020 : 0x400000); c.m.bar.blue.color.setHex(on && !ph ? 0x2040ff : 0x000040);
  }
  // wheels: only the cars near you have ones that turn
  const near = (!!c.driver || m.live) && dist2(c.x, c.z, pl.x, pl.z) < 1600;
  if (near && c.driver) { const want = clamp(c.steer * (c === pl.car ? -0.5 : 0.5), -0.5, 0.5); c.wheelA = (c.wheelA || 0) + (want - (c.wheelA || 0)) * Math.min(1, dt * 12); }
  spinWheels(m, near, c.v * dt, c.wheelA || 0);
  m.hl.visible = G.night && !!c.driver && !c.dead;
  if (c === G.player.car) {
    const on = G.night && !c.dead, [fx, fz] = fwd(c.a);
    R.head.visible = on; R.head.intensity = on ? 9 : 0;
    if (on) { R.head.position.set(c.x + fx * (c.C.len / 2 + 0.2), 1.0, c.z + fz * (c.C.len / 2 + 0.2)); R.head.target.position.set(c.x + fx * 24, 0, c.z + fz * 24); }
  }
}
// Where you are on the stretch of road you're driving: s = along it (0 at the corner ahead), u = how far right of the center line
function onRoad(c, x, z) { const [nx, nz] = nodePos(c.node[0], c.node[1]), D = DIRS[c.d], [rx, rz] = right(dirAng(c.d)); return [(x - nx) * D[0] + (z - nz) * D[1], (x - nx) * rx + (z - nz) * rz]; }
// something you drive around, not wait behind: parked, wrecked, left in the road, or a driver who hasn't moved in a while
const standing = (c, o) => Math.abs(o.v) < 0.8 && (!o.driver || o.dead || ((o === G.player.car || (c.waitT || 0) > 5) && (o.stillT || 0) > 2));
// how far a car reaches to each side, seen along direction a
const halfAcross = (o, a) => Math.abs(Math.cos(o.a - a)) * o.C.wid / 2 + Math.abs(Math.sin(o.a - a)) * o.C.len / 2;
// Something in the way on this stretch? Returns a point to steer at that goes around its left side (wait = somebody's coming)
function around(c) {
  if (!c.node || c.turning) return null;
  const a = dirAng(c.d), D = DIRS[c.d], [rx, rz] = right(a), [s, u] = onRoad(c, c.x, c.z); let want = LANE, close = 99;
  for (const o of G.cars) {
    if (o === c || dist2(o.x, o.z, c.x, c.z) > 500 || !standing(c, o)) continue;
    const [os, ou] = onRoad(c, o.x, o.z), rel = os - s; if (rel < -4.6 || rel > 18 || os > -ROAD / 2 || ou < -1) continue;
    const w = ou - halfAcross(o, a) - c.C.wid / 2 - 0.4; if (w < want) { want = w; close = Math.min(close, rel); }
  }
  if (want >= LANE || want < -LANE - 0.6) return null;
  let wait = false;
  if (want - c.C.wid / 2 < 0.1 && close > 3) for (const o of G.cars) {   // over the center line: let oncoming cars by first
    if (o === c || !o.driver || dist2(o.x, o.z, c.x, c.z) > 1100) continue;
    const [os, ou] = onRoad(c, o.x, o.z); if (os - s > 1 && os - s < 30 && ou < 1.2 && ou > -ROAD / 2 && Math.cos(o.a - a) < -0.3 && (Math.abs(o.v) > 0.8 || os - s < 12)) { wait = true; break; }
  }
  const ahead = Math.max(5.5, Math.abs(c.v) * 0.55);
  return { x: c.x + D[0] * ahead + rx * (want - u), z: c.z + D[1] * ahead + rz * (want - u), wait, close };
}
function aiTraffic(c, dt) {
  if (!c.node) routeFrom(c);
  const pos = onRoad(c, c.x, c.z);
  if (dist2(c.x, c.z, c.wp[0], c.wp[1]) < 6.5 || (!c.turning && pos[0] > -(ROAD / 2 + 2.5) && Math.abs(pos[1] - LANE) < 6)) advanceRoute(c, null);
  const dodge = around(c);
  const want = dodge ? angTo(c.x, c.z, dodge.x, dodge.z) : angTo(c.x, c.z, c.wp[0], c.wp[1]);
  const da = angWrap(want - c.a);
  let target = c.flee > 0 ? 18 : (c.patrol ? 10 : 9);
  if (Math.abs(da) > 0.4) target = Math.min(target, 5.5);
  if (dodge) target = Math.min(target, dodge.close < 8 ? 5.5 : 7.5);
  c.flee = Math.max(0, c.flee - dt);
  // stop for whatever is ahead
  const [fx, fz] = fwd(c.a), look = 7 + c.v * 0.5;
  let block = false;
  const chk = (x, z, w) => { const px = x - c.x, pz = z - c.z, t = px * fx + pz * fz; if (t > 0 && t < look) { const lat = Math.abs(px * fz - pz * fx); if (lat < w) block = true; } };
  let nose = false;
  for (const o of G.cars) {
    if (o === c || block || dist2(o.x, o.z, c.x, c.z) > 196) continue;
    if (standing(c, o)) {   // you steer around these: only a problem if you're about to touch it
      const px = o.x - c.x, pz = o.z - c.z, t = px * fx + pz * fz, lat = Math.abs(px * fz - pz * fx), reach = c.C.len / 2 + Math.abs(Math.cos(o.a - c.a)) * o.C.len / 2 + Math.abs(Math.sin(o.a - c.a)) * o.C.wid / 2;
      if (t > 0 && t < reach + 0.7 && lat < halfAcross(o, c.a) + c.C.wid / 2 - 0.05) nose = true;
      continue;
    }
    // two drivers waiting on each other: one of them goes
    if (o.driver === 'npc' && (c.waitT || 0) > 2.5 && (o.waitT || 0) > 2.5 && c.id < o.id) continue;
    chk(o.x, o.z, 1.9);
  }
  const pl = G.player;
  if (!block) { if (pl.car) { if (pl.car !== c) chk(pl.car.x, pl.car.z, 1.9); } else chk(pl.x, pl.z, 1.4); }
  if (!block) for (const p of G.peds) if (!p.dead && !p.car && dist2(p.x, p.z, c.x, c.z) < 100) chk(p.x, p.z, 1.3);
  if (dodge && dodge.wait) block = true;
  if (nose && !(c.revT > 0) && c.flee <= 0) { c.revT = 0.9; c.revS = 0.25; }   // nosed in too close: back up a little, then go around
  c.waitT = block && Math.abs(c.v) < 0.8 ? (c.waitT || 0) + dt : Math.abs(c.v) > 2 ? 0 : c.waitT || 0;
  if (block && c.flee <= 0) { target = 0; c.honkT -= dt; if (c.honkT <= 0 && c.v < 1 && Math.random() < 0.02) { Snd.sfx(HORN[c.type] || 'horn3', vol(c.x, c.z) * 0.6); c.honkT = 4; } }
  stuck(c, dt, target);
  if (c.revT > 0) { c.revT -= dt; drive(c, c.revS || -Math.sign(da) || 1, -5, dt); return; }
  drive(c, clamp(da * 2.2, -1, 1), target, dt);
}
function aiCop(c, dt) {
  const pl = G.player; const [tx, tz] = lis();
  const d = dist(c.x, c.z, tx, tz);
  // got there: everyone out (player on foot) — or box the car in
  // (cars can't drive onto the walking street, so they pull up and come in on foot)
  if (!pl.car && (d < 13 || (d < 42 && (onWalk(tx, tz) || inCourt(tx, tz)))) && !c.dumped) { c.v *= Math.max(0, 1 - dt * 5); if (Math.abs(c.v) < 1.5) { c.dumped = true; spawnCrewFor(c); exitCrew(c); c.crew.forEach(p => p.unit = c); c.ai = 'parked'; c.driver = null; c.m.head.visible = false; } return; }
  if (c.dumped && !pl.car) { c.v *= 0.9; return; }
  // wait for the crew to get back in before chasing
  if (c.dumped && c.crew.some(p => !p.dead && !p.car && dist2(p.x, p.z, c.x, c.z) < 900)) { c.v *= Math.max(0, 1 - dt * 4); return; }
  c.dumped = false;
  const los = d < 34 && rayHit(c.x, c.z, tx, tz, 1) >= 0.98;
  let wx, wz;
  if (los && clearOfPosts(c.x, c.z, tx, tz)) { wx = tx; wz = tz; c.node = null; }   // straight at you; otherwise along the streets
  else {
    if (!c.node) routeFrom(c);
    if (dist2(c.x, c.z, c.wp[0], c.wp[1]) < 8) advanceRoute(c, [tx, tz]);
    wx = c.wp[0]; wz = c.wp[1]; const k = around(c); if (k) { wx = k.x; wz = k.z; }
  }
  const da = angWrap(angTo(c.x, c.z, wx, wz) - c.a);
  let target = c.C.spd * (c.rival ? 0.95 : 0.85);
  if (Math.abs(da) > 0.6) target *= 0.55;
  if (los && pl.car && d < 8) target = Math.max(6, Math.abs(pl.car.v) + 2);
  stuck(c, dt, target);
  if (c.revT > 0) { c.revT -= dt; drive(c, c.revS || -Math.sign(da) || 1, -6, dt); return; }
  drive(c, clamp(da * 2.5, -1, 1), target, dt);
  // cops in the passenger seat shoot at a fleeing car from 2 stars
  if (pl.car && los && d < 20 && heatLevel() >= 2) {
    c.shootT = (c.shootT || rand(1, 2)) - dt;
    if (c.shootT <= 0) { c.shootT = c.rival ? rand(0.6, 1) : rand(1.1, 1.8); const [rx, rz] = right(c.a); fire({ x: c.x, z: c.z, car: c, kind: c.rival ? 'rival' : 'cop' }, 'pistol', c.x + rx * 0.6, 1.4, c.z + rz * 0.6, tx, 0.9, tz, 3); }
  }
}
// a car that hunts the player for a job (the repo owner, crews). Set c.ai = 'script', c.script = chaseScript, c.driver = 'npc'.
// c.giveUp: distance he gives up at; c.onFoot(c): called once he stops next to you on foot; c.shooter: passenger shoots
export function chaseScript(c, dt) {
  const pl = G.player; const [tx, tz] = lis();
  const d = dist(c.x, c.z, tx, tz);
  if (c.giveUp && d > c.giveUp) { c.script = null; c.ai = 'traffic'; routeFrom(c); if (c.onGiveUp) c.onGiveUp(c); return; }
  if (!pl.car && (d < 10 || (d < 42 && (onWalk(tx, tz) || inCourt(tx, tz))))) {
    c.v *= Math.max(0, 1 - dt * 5);
    if (Math.abs(c.v) < 1.5 && c.onFoot) { const f = c.onFoot; c.onFoot = null; c.driver = null; c.m.head.visible = false; c.ai = 'parked'; c.script = null; f(c); }
    return;
  }
  const los = d < 34 && rayHit(c.x, c.z, tx, tz, 1) >= 0.98;
  let wx, wz;
  if (los && clearOfPosts(c.x, c.z, tx, tz)) { wx = tx; wz = tz; c.node = null; }   // straight at you; otherwise along the streets
  else { if (!c.node) routeFrom(c); if (dist2(c.x, c.z, c.wp[0], c.wp[1]) < 8) advanceRoute(c, [tx, tz]); wx = c.wp[0]; wz = c.wp[1]; const k = around(c); if (k) { wx = k.x; wz = k.z; } }
  const da = angWrap(angTo(c.x, c.z, wx, wz) - c.a);
  let target = c.C.spd * (c.chaseK || 0.85);
  if (Math.abs(da) > 0.6) target *= 0.55;
  stuck(c, dt, target);
  if (c.revT > 0) { c.revT -= dt; drive(c, c.revS || -Math.sign(da) || 1, -6, dt); return; }
  drive(c, clamp(da * 2.5, -1, 1), target, dt);
  if (c.shooter && los && d < 20 && !pl.dead) {
    c.shootT = (c.shootT || rand(1, 2)) - dt;
    if (c.shootT <= 0) { c.shootT = rand(1.0, 1.6); const [rx, rz] = right(c.a); fire({ x: c.x, z: c.z, car: c, kind: 'gang' }, 'pistol', c.x + rx * 0.6, 1.4, c.z + rz * 0.6, tx, pl.car ? 0.9 : 1.1, tz, 3); }
  }
}
// a car that drives to c.goal = [x, z] over the road graph (street racers). c.goalK scales its speed
export function goScript(c, dt) {
  if (!c.goal) { c.v *= 0.95; return; }
  const [tx, tz] = c.goal, d = dist(c.x, c.z, tx, tz);
  const los = d < 40 && rayHit(c.x, c.z, tx, tz, 1) >= 0.98;
  let wx, wz;
  if (los && clearOfPosts(c.x, c.z, tx, tz)) { wx = tx; wz = tz; c.node = null; }   // straight at you; otherwise along the streets
  else { if (!c.node) routeFrom(c); if (dist2(c.x, c.z, c.wp[0], c.wp[1]) < 10) advanceRoute(c, [tx, tz]); wx = c.wp[0]; wz = c.wp[1]; const k = around(c); if (k) { wx = k.x; wz = k.z; } }
  const da = angWrap(angTo(c.x, c.z, wx, wz) - c.a);
  let target = c.C.spd * (c.goalK || 1);
  if (Math.abs(da) > 0.6) target *= 0.55;
  stuck(c, dt, target);
  if (c.revT > 0) { c.revT -= dt; drive(c, c.revS || -Math.sign(da) || 1, -6, dt); return; }
  drive(c, clamp(da * 2.5, -1, 1), target, dt);
}
function spawnCrewFor(c) {
  if (c.crew.some(p => !p.dead)) return;
  const n = c.rival ? 1 : 2;
  c.crew = [];
  for (let i = 0; i < n; i++) {
    const p = addPerson(c.rival ? 'rival' : 'cop', c.x, c.z, c.rival ? RIVAL_LOOK : COP_LOOK(), { state: 'chase', name: c.rival ? NAMES.rivalFull : null });
    p.car = c; p.unit = c; c.crew.push(p);
    if (c.rival) p.onFended = () => { };
  }
}
// wedged against something: back up, a bit further each time and at a different angle. If that keeps failing, get back
// into the nearest lane (when you aren't looking, or after a good while)
function stuck(c, dt, target) {
  if (Math.abs(c.v) > 4) { c.freeT = (c.freeT || 0) + dt; if (c.freeT > 2.5) c.stuckN = 0; }
  if (target > 2 && Math.abs(c.v) < 0.8) {
    c.stuckT += dt;
    if (c.stuckT > 1.4) {
      const n = c.stuckN = (c.stuckN || 0) + 1; c.freeT = 0; c.stuckT = 0;
      c.revT = 1.1 + 0.45 * Math.min(n - 1, 3); c.revS = n > 1 ? (Math.random() < 0.5 ? -1 : 1) : 0;
      if (n >= 4 && (n >= 9 || !inView(c.x, c.z))) {
        routeFrom(c);
        const D = DIRS[c.d], [rx, rz] = right(dirAng(c.d)), [nx, nz] = nodePos(c.node[0], c.node[1]), k = clamp((nx - c.x) * D[0] + (nz - c.z) * D[1], ROAD / 2 + 6, PITCH - ROAD / 2 - 6);
        c.x = nx - D[0] * k + rx * LANE; c.z = nz - D[1] * k + rz * LANE; c.a = dirAng(c.d); c.v = 0; c.revT = 0; c.stuckN = 0;
      }
    }
  } else c.stuckT = 0;
}
export function ejectDriver(c, panic) {
  if (c.driver !== 'npc') return null;
  c.driver = null; c.m.head.visible = false;
  if (c.crew.length) { exitCrew(c); c.crew.forEach(p => { p.unit = c; }); c.ai = 'parked'; return null; }
  const [rx, rz] = right(c.a);
  const r = pushOut(c.x - rx * 1.6, c.z - rz * 1.6, 0.35);
  const p = addPerson('ped', r.x, r.z, c.driverLook || randomLook());
  scare(p, c.x, c.z); if (panic) p.flee = 12;
  c.ai = 'parked';
  return p;
}
function settle(c) {
  const [fx, fz] = fwd(c.a), o = c.C.len / 2 - c.C.wid / 2, r = carR(c);
  for (const s of [1, -1, 0]) { const cx = c.x + fx * o * s, cz = c.z + fz * o * s, q = pushOut(cx, cz, r); if (q.hit) { c.x += q.x - cx; c.z += q.z - cz; } }
}
const bumps = {};   // pair -> last time they touched
function collideCars() {
  if (Object.keys(bumps).length > 200) for (const k in bumps) delete bumps[k];
  const list = G.cars;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (dist2(a.x, a.z, b.x, b.z) > 49) continue;
    const ca = carCircles(a), cb = carCircles(b), ra = carR(a), rb = carR(b);
    let hit = false;
    for (const p of ca) for (const q of cb) {
      const dx = p[0] - q[0], dz = p[1] - q[1], d2 = dx * dx + dz * dz, rr = ra + rb;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2), k = (rr - d) / d;
        const ma = a.dead ? 4 : (!a.driver && a !== G.player.car ? 2 : 1), mb = b.dead ? 4 : (!b.driver && b !== G.player.car ? 2 : 1);
        const wa = mb / (ma + mb), wb = ma / (ma + mb);   // the lighter car moves more
        a.x += dx * k * wa; a.z += dz * k * wa; b.x -= dx * k * wb; b.z -= dz * k * wb;
        settle(a); settle(b);   // a shove never pushes a car into a building
        hit = true;
      }
    }
    if (hit) {
      // who hit whom from behind? the car in front keeps its speed; the one behind eats it
      const pc = G.player.car, other = a === pc ? b : b === pc ? a : null;
      let rearEnded = false;
      if (other) {
        const [fx, fz] = fwd(pc.a), behind = (other.x - pc.x) * fx + (other.z - pc.z) * fz < -0.5;
        rearEnded = behind && Math.cos(other.a - pc.a) > 0.3 && pc.v >= -0.5;   // any speed: a car behind you never slows you down
      }
      if (rearEnded) {
        if (other.v * Math.cos(other.a - pc.a) > pc.v + 0.5) pc.v = Math.min(pc.v + 1, other.v);   // a shove forward, never a stop
        other.v = Math.min(other.v, pc.v * 0.9);
        if (!pc.dead && other.v > 6) { Snd.sfx('bump', vol(pc.x, pc.z)); G.shake = Math.max(G.shake || 0, 0.15); }
        continue;
      }
      // one crash = one hit: while two cars stay touching, the speed loss + damage don't repeat every frame
      const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id, now = G.t || performance.now() / 1000;
      if (bumps[key] && now - bumps[key] < 0.5) { bumps[key] = now; continue; }
      bumps[key] = now;
      const rel = Math.abs(a.v - b.v * Math.cos(a.a - b.a));
      if (rel > 5) {
        const by = a === G.player.car || b === G.player.car ? G.player : null;
        damageCar(a, rel * 1.3, by); damageCar(b, rel * 1.3, by);
        Snd.sfx(rel > 12 ? 'crash' : 'bump', vol(a.x, a.z));
        burst((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 'debris', rel > 12 ? 6 : 2, 1, a.color);
        if (by) { G.shake = Math.max(G.shake || 0, Math.min(0.5, rel / 30)); const other = a === G.player.car ? b : a; if (other.cop && !other.dead && other.driver) crime('hitCop', other.x, other.z, -0.6); if (other.driver === 'npc' && other.ai === 'traffic') other.flee = 6; }
      }
      // trade some speed
      const va = a.v, vb = b.v; a.v = va * 0.6 + vb * 0.15; b.v = vb * 0.6 + va * 0.15;
      if (a.ai === 'parked' && !a.driver) a.v = 0; if (b.ai === 'parked' && !b.driver) b.v = 0;
    }
  }
}
// clear everything (new game / back to title)
export function clearWorld() {
  stopAlarms();
  for (const p of G.peds.slice()) removePerson(p);
  for (const c of G.cars.slice()) removeCar(c);
  clearPickups();
  for (const s of CITY.parking) s.car = null;
  G.heat = 0; G.coverT = 0; G.rivalOut = false; HEAT.bustT = 0; HEAT.evade = 0; heatCbs = [];
  Snd.setSiren(0, 0);
}
void colsNear; void WEAPONS; void T;
