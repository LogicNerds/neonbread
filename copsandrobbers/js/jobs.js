// Street jobs (open world): repeatable, picked from the phone or at home. No story, no ending.
// Store Stickup, Car Theft, Collections, Pharmacy Break-in, The Buy. Pay scales with your level.
import { R, makeMarker, burst } from './gfx.js';
import { CITY, pushOut } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$, angWrap, angTo } from './state.js';
import { STORE_NAME, theName, NAMES, NBX, NBZ, JOBS, CARS, hoodAt, HOOD_NAME, roadX, roadZ, hasRoad, isCorner, BUSINESSES, ROB_BIZ, DRUG_KEYS, isGun } from './config.js';
import { damageGoal, hitProp } from './smash.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { driveTraffic, addPerson, addCar, removePerson, removeCar, setHeat, heatLevel, spawnRival, toast, laneSpot, randomLook, GANG_LOOK, COP_LOOK, dropCash, lis, crime, chaseScript, goScript, ejectDriver, buildingAlarm, carAlarm } from './world.js';
import { pay, wantFor } from './economy.js';
import { chopSpot, exitCar } from './play.js';
import { enterRoom, leaveRoom, ROOMS, aggroGuards } from './interior.js';

// set by main.js: say(lines, done), complete(M, result), fail(M, reason)
export const MX = { say: null, complete: null, fail: null };
const lvlMul = () => 1 + 0.07 * (G.save.level - 1);   // pay grows with your level
export const payOf = n => Math.round(n * lvlMul() / 10) * 10;

// ---------------------------------------------------------------- helpers
export function addMark(x, z, col) { const m = makeMarker(col); m.position.set(x, 0, z); R.scene.add(m); const k = { x, z, m, col }; G.markers.push(k); return k; }
export function moveMark(k, x, z) { k.x = x; k.z = z; k.m.position.set(x, 0, z); }
export function dropMark(k) { if (!k) return; R.scene.remove(k.m); const i = G.markers.indexOf(k); if (i >= 0) G.markers.splice(i, 1); }
export function clearMarks() { for (const k of G.markers) R.scene.remove(k.m); G.markers.length = 0; }
export const pry = s => G.save.weapons.crowbar && G.save.weapons.crowbar.own ? s * 0.55 : s;   // a crowbar makes short work of locks and doors
export const picks = () => pry(1) < 1 ? 2 : 3;
export const near = (x, z, r) => { const [px, pz] = lis(); return dist2(px, pz, x, z) < r * r; };
export const obj = (M, t) => { M.objective = t; G.hud.objective = t; };
function roadSpotNear(x, z, minD, maxD) {
  for (let k = 0; k < 400; k++) {
    const i = irand(0, NBX), j = irand(0, NBZ), d = irand(0, 3);
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]][d];
    if (!hasRoad(i, j, d)) continue;
    const s = rand(12, 52), p = laneSpot(i, j, d, s);
    const dd = dist(p[0], p[1], x, z);
    if (dd >= minD && dd <= maxD) return [p[0], p[1], Math.atan2(DIR[0], DIR[1])];
  }
  return null;
}
function forceRival(x, z) { const sp = roadSpotNear(x, z, 30, 60); if (sp && !G.rivalOut) spawnRival(sp); }
// night jobs: if it isn't dark yet, you wait for it (the clock jumps to 11 PM)
export function waitForDark() { const h = G.save.clock || 8; if (h >= 20 || h < 5) return; G.save.clock = 23; toast('YOU WAIT FOR DARK. 11:00 PM', '#9aaad8'); }
export function own(M, thing) { (M.owned = M.owned || []).push(thing); return thing; }
export function newZone(w) { const a = rand(0.1, 0.9 - w); return [a, a + w]; }
export function meterTick(m, dt) { m.pos += m.dir * dt * m.speed; if (m.pos > 1) { m.pos = 1; m.dir = -1; } if (m.pos < 0) { m.pos = 0; m.dir = 1; } }
// "lose the heat" finish used by several jobs
export function getAway(M, pay, extra) {
  if (heatLevel() === 0 && G.heat < 0.5 && !G.inside) MX.complete(M, Object.assign({ cash: pay }, extra || {}));
}

// ---------------------------------------------------------------- THE BACK ROOM (store stickup)
// [FIXER]'s inside guy says the bookies' week of cash sits in the store's back-office safe until pickup.
// Stick up the clerk, walk him to the back office, keep your gun on him while he opens the safe
// (look away and he hits the silent alarm), take the bag, lose the heat. [FIXER] takes 40%.
const FIXER_CUT = 0.4;
const stickup = {
  id: 'stickup', giver: 'fixer',
  brief: () => [['fixer', pick([
    'My guy says the bookies drop their week at a Day n Nite. It sits in the back-office safe till pickup. Get it.',
    'Back-office safe, Day n Nite. Bookie money. The clerk knows the combo. Make him remember it.',
  ])], ['fixer', 'The register\'s yours if you want it. The safe, I take forty percent. My tip, my guy.']],
  start(M) {
    const open = CITY.stores.filter(st => !(st.cool > G.t));
    M.store = pick(open.length ? open : CITY.stores);
    M.mark = addMark(M.store.x, M.store.z);
    M.bag = Math.round((irand(2000, 3000) + 400 * (G.save.level - 1)) / 10) * 10;
    M.stage = 0;
    obj(M, 'GO TO THE MARKED DAY N NITE' + (M.store.hood === 'down' ? ' (IT HAS A GUARD)' : '') + ' AND STICK UP THE CLERK');
  },
  actions(M) {
    const rm = ROOMS.store;
    if (!G.inside && M.stage < 3 && !G.player.car && near(M.store.x, M.store.z, 3)) return [{ label: 'GO INSIDE', pri: 5, fn: () => enterStoreJob(M) }];
    if (G.inside && G.inside.kind === 'store' && M.stage === 1) {
      const dx = rm.ox + 5.4, dz = rm.oz - rm.d / 2 + 0.9;
      if (near(dx, dz, 1.8)) return [{ label: 'TAKE HIM INTO THE BACK OFFICE', pri: 6, fn: () => enterOffice(M) }];
    }
    if (G.inside && G.inside.kind === 'office' && M.stage === 2 && !M.safe) {
      const o = ROOMS.office, sx = o.ox + o.safe[0], sz = o.oz + o.safe[1] + 1.4;
      if (near(sx, sz, 2.4)) return [{ label: 'MAKE HIM OPEN THE SAFE', pri: 6, fn: () => { M.safe = { t: 0, away: 0 }; Snd.sfx('click'); } }];
    }
    return [];
  },
  update(M, dt) {
    if (M.safe && M.stage === 2) {
      const I = G.inside, c = I && I.clerk, pl = G.player;
      if (!I || I.kind !== 'office' || !c || c.dead) return;
      const o = ROOMS.office, toHim = angTo(pl.x, pl.z, c.x, c.z), onHim = isGun(pl.weapon) && (pl.target === c || Math.min(Math.abs(angWrap(toHim - pl.a)), Math.abs(angWrap(toHim - G.camYaw))) < 0.7) && near(c.x, c.z, 5);
      if (onHim) { M.safe.t += dt; M.safe.away = 0; } else M.safe.away += dt;
      G.hud.progress = { label: onHim ? 'HE\'S WORKING THE DIAL. KEEP YOUR GUN ON HIM' : 'KEEP YOUR GUN ON HIM!', k: M.safe.t / 7 };
      if (M.safe.away > 1.3 && !M.alarm) { M.alarm = true; Snd.sfx('alarm'); toast('HE HIT THE SILENT ALARM', '#ff6a6a'); setHeat(Math.max(G.heat + 1, 3)); }
      if (M.safe.t >= 7) {
        M.stage = 3; G.hud.progress = null; dropMark(M.inMark); M.inMark = null;
        const mine = Math.round(M.bag * (1 - FIXER_CUT) / 10) * 10; M.pay = mine;
        Snd.sfx('cash'); toast('THE BAG: ' + fmt$(M.bag) + '. YOUR 60%: ' + fmt$(mine), '#7dff8a');
        setHeat(Math.max(G.heat, 2.5)); obj(M, 'GET OUT THE BACK DOOR AND LOSE THE HEAT');
        void o;
      }
    }
    if (M.stage === 3) getAway(M, M.pay, { note: NAMES.fixer + ' TOOK HIS 40% (' + fmt$(M.bag - M.pay) + ')' });
  },
  cleanup() { G.hud.progress = null; },
};
function enterStoreJob(M) {
  const rm = ROOMS.store; M.inMark = addMark(rm.ox + rm.register[0], rm.oz + rm.register[1] + 1.4);
  obj(M, 'STICK UP THE CLERK. KEEP YOUR GUN ON HIM.');
  enterRoom('store', M.store, {
    guards: M.store.hood === 'down' ? 1 : 0,
    onRobbed: () => {
      M.stage = 1; M.store.cool = G.t + 300; dropMark(M.inMark); M.inMark = addMark(rm.ox + 5.4, rm.oz - rm.d / 2 + 0.9);
      obj(M, 'WALK HIM TO THE BACK OFFICE (THE DOOR BEHIND THE COUNTER, ON THE RIGHT)');
    },
    onExit: () => { dropMark(M.inMark); M.inMark = null; if (M.stage === 1) { M.stage = 0; obj(M, 'GO BACK IN. THE SAFE IS STILL THERE'); } },
  });
}
function enterOffice(M) {
  const o = ROOMS.office;
  leaveRoom(true);
  M.stage = 2; M.safe = null; M.inMark = addMark(o.ox + o.safe[0], o.oz + o.safe[1] + 1.4);
  obj(M, 'MAKE HIM OPEN THE SAFE. DON\'T TAKE YOUR GUN OFF HIM.');
  enterRoom('office', M.store, {
    panic: true, noCustomers: true, guards: 0,
    onExit: () => { dropMark(M.inMark); M.inMark = null; G.hud.progress = null; if (M.stage === 2) MX.fail(M, 'YOU LEFT THE SAFE BEHIND'); },
  });
}

// ---------------------------------------------------------------- THE ORDER (car theft)
// [CHOP] has a buyer for 3 cars. Each one is a different problem, picked from 10. 15 minutes for the
// whole order: $1,500 a car (more as you level, docked for damage) and a $3,000 bonus for all three.
const ORDER_TIME = 15 * 60, CAR_PAY = 1500, ORDER_BONUS = 3000;
const SECURITY = GANG_LOOK;
function freeSpot(test) {
  const ok = CITY.parking.filter(sp => !sp.car && test(sp) && !G.cars.some(c => dist2(c.x, c.z, sp.x, sp.z) < 25) && !near(sp.x, sp.z, 35));
  return ok.length ? pick(ok) : pick(CITY.parking);
}
const inHood = (...h) => sp => h.includes(hoodAt(sp.x, sp.z));
function orderCar(M, E, sp, type, extra) {
  E.car = own(M, addCar(type || E.type, sp.x, sp.z, sp.a, Object.assign({ ai: 'parked', color: pick(['#b01818', '#e8c030', '#1a6ae8', '#e8e8e8', '#101010', '#2a8a3a']), mission: true, noDespawn: true }, extra || {})));
  return E.car;
}
function sentries(M, E, n, x, z, look, aggroOnSpot) {
  E.crew = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3), q = pushOut(x + Math.sin(a) * 3.2, z + Math.cos(a) * 3.2, 0.45), gx = q.x, gz = q.z;   // never inside a wall or a container
    const g = own(M, addPerson('gang', gx, gz, look ? look() : GANG_LOOK(), { mission: true, noDespawn: true, weapon: i === 2 ? 'smg' : 'pistol', cash: irand(40, 140) }));
    g.enemy = true; g.sentry = true; g.home = [gx, gz]; g.homeA = a; E.crew.push(g);
    if (aggroOnSpot) g.onSpot = aggroOnSpot;
  }
  for (const g of E.crew) g.group = E.crew;
}
function lockMeter(label) { G.actionLock = true; G.hud.meter = { kind: 'carlock', wait: 0.3, pos: 0, dir: 1, speed: 0.9, zone: newZone(0.17), hits: 0, need: picks(), label, col: '#ffd23a' }; }
const SCEN = {
  tracker: { name: 'TRACKER', hint: 'IT HAS A TRACKER: THE COPS FOLLOW YOU ALL THE WAY', setup(M, E) { orderCar(M, E, freeSpot(inHood('down', 'flats'))); },
    onEnter(M, E) { toast('TRACKER! THE COPS CAN SEE IT. ' + NAMES.chop + ' WILL KILL IT', '#ff6a6a'); setHeat(Math.max(G.heat, 2)); },
    update(M, E) { if (G.player.car === E.car) G.heat = Math.max(G.heat, 2); }, hotOk: true },
  guarded: { name: 'GUARDED', hint: 'THE OWNER AND HIS BOYS ARE STANDING AROUND IT', setup(M, E) { const sp = freeSpot(inHood('flats', 'docks')); orderCar(M, E, sp); sentries(M, E, 3, sp.x, sp.z); } },
  driveway: { name: 'CANYON CREST DRIVEWAY', hint: 'LOCKED, IN ' + NAMES.hills + '. PICK THE LOCK. PATROLS EVERYWHERE', setup(M, E) { orderCar(M, E, freeSpot(inHood('hills')), 'muscle'); E.locked = true; } },
  yard: { name: 'HUNTER PARK YARD', hint: 'CHAINED UP IN A ' + NAMES.docks + ' YARD. CUT THE CHAIN. A YARD GUARD WALKS IT', setup(M, E) { const sp = freeSpot(inHood('docks')); orderCar(M, E, sp, 'pickup'); E.chained = true; sentries(M, E, 1, sp.x, sp.z, SECURITY); } },
  moving: { name: 'MOVING TARGET', hint: 'THE OWNER IS DRIVING IT AROUND. STOP HIM AND PULL HIM OUT', setup(M, E) {
    const sp = roadSpotNear(G.player.x, G.player.z, 60, 160) || [CITY.parking[0].x, CITY.parking[0].z, 0];
    E.car = own(M, addCar(E.type, sp[0], sp[1], sp[2], { ai: 'traffic', mission: true, noDespawn: true, color: '#e8c030', driverLook: randomLook() })); driveTraffic(E.car);
  } },
  valet: { name: 'THE VALET', hint: 'PARKED AT THE VALET. BRIBE HIM ($500) OR ROUGH HIM UP FOR THE KEYS', setup(M, E) {
    const P = CITY.places[pick(['nightclub', 'golf'])], a = P.a || 0, x = P.x + Math.sin(a) * 6 + Math.cos(a) * 5, z = P.z + Math.cos(a) * 6 - Math.sin(a) * 5;
    orderCar(M, E, { x, z, a: a + Math.PI / 2 }, 'muscle'); E.keys = false;
    E.valet = own(M, addPerson('npc', P.x + Math.sin(a) * 2.5, P.z + Math.cos(a) * 2.5, Object.assign(randomLook(), { shirt: '#c81e1e', pants: '#1a1a1e', top: null, hat: 'cap', capCol: '#1a1a1e' }), { state: 'stand', home: [P.x + Math.sin(a) * 2.5, P.z + Math.cos(a) * 2.5], mission: true, noDespawn: true }));
    E.valet.faceP = true; E.valet.noFlee = true;
  } },
  rival: { name: 'RIVAL CREW\'S RIDE', hint: 'IT BELONGS TO A CREW. THEY\'LL COME OUT SHOOTING', setup(M, E) { orderCar(M, E, freeSpot(inHood('flats', 'down')), null, { color: '#2a8ad8' }); },
    onEnter(M, E) { if (E.sprung) return; E.sprung = true; MX.say([['gang', 'Yo! That\'s OUR ride!']]);
      for (let i = 0; i < 4; i++) { const a = i * 1.6, gx = E.car.x + Math.sin(a) * 16, gz = E.car.z + Math.cos(a) * 16; const g = own(M, addPerson('gang', gx, gz, GANG_LOOK(), { mission: true, noDespawn: true, weapon: i % 2 ? 'smg' : 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; } } },
  showroom: { name: 'SHOWROOM CLEAN', hint: 'THE BUYER WANTS IT PERFECT: OVER 80% OR NO PAY. PAYS DOUBLE', setup(M, E) { orderCar(M, E, freeSpot(inHood('down', 'hills')), 'muscle'); E.mult = 2; E.minHp = 0.8; } },
  offduty: { name: 'OFF-DUTY COP', hint: 'A COP\'S OWN CAR, PARKED BY ROSE\'S CAFE. 3 STARS THE SECOND YOU TAKE IT', setup(M, E) {
    const P = CITY.places.diner, a = P.a || 0; orderCar(M, E, { x: P.x + Math.sin(a) * 6 - Math.cos(a) * 6, z: P.z + Math.cos(a) * 6 + Math.sin(a) * 6, a: a + Math.PI / 2 }, 'sedan', { color: '#1e2228' });
  }, onEnter(M, E) { setHeat(Math.max(G.heat, 3)); toast('IT WAS A COP\'S CAR', '#ff6a6a'); } },
  quick: { name: 'QUICK GRAB', hint: 'THE OWNER JUST RAN INSIDE. YOU HAVE 60 SECONDS ONCE YOU GET CLOSE', setup(M, E) { orderCar(M, E, freeSpot(inHood('down', 'flats', 'docks'))); E.clock = null; },
    update(M, E, dt) {
      if (E.clock == null && near(E.car.x, E.car.z, 40)) { E.clock = 60; toast('THE OWNER WILL BE BACK IN 60 SECONDS', '#ffd23a'); }
      if (E.clock != null && E.clock > 0 && G.player.car !== E.car && !E.taken) { E.clock -= dt; E.tag = Math.ceil(E.clock) + 'S BEFORE HE\'S BACK'; if (E.clock <= 0) { E.tag = ''; const g = own(M, addPerson('gang', E.car.x + 4, E.car.z + 4, randomLook(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(60, 200) })); g.enemy = true; g.aggro = true; MX.say([['gang', 'HEY! GET AWAY FROM MY CAR!']]); } }
    } },
};
const SCEN_IDS = Object.keys(SCEN);
if (typeof window !== 'undefined') window.__ORDER = { SCEN, nextCar: M => nextCar(M) };   // test hook
const cartheft = {
  id: 'cartheft', giver: 'chop',
  brief: () => [['chop', pick(['Got a buyer. Three cars, fifteen minutes. Every one of them\'s a headache.', 'Big order. Three rides. Don\'t bring me junk, and don\'t take all day.'])]],
  start(M) {
    const L = G.save.level;
    M.types = L >= 12 ? ['muscle', 'sedan', 'van'] : L >= 6 ? ['sedan', 'pickup', 'muscle'] : ['hatch', 'sedan', 'pickup'];
    M.list = SCEN_IDS.slice().sort(() => Math.random() - 0.5).slice(0, 3).map(id => ({ id, S: SCEN[id], type: pick(M.types), mult: 1 }));
    M.i = -1; M.left = ORDER_TIME; M.paid = 0; M.delivered = 0; M.usesChop = true;
    nextCar(M);
  },
  onEnterCar(M, c) {
    const E = M.list[M.i]; if (!E || c !== E.car) return;
    if (!E.taken) { E.taken = true; if (E.S.onEnter) E.S.onEnter(M, E); else { carAlarm(c); toast('CAR ALARM!', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); } }
    dropMark(M.mark); const sp = chopSpot(); M.mark = addMark(sp.x, sp.z);
  },
  onExitCar(M, c) { const E = M.list[M.i]; if (E && c === E.car && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); } },
  actions(M) {
    const E = M.list[M.i]; if (!E || !E.car || G.hud.meter) return [];
    const c = E.car, pl = G.player, out = [];
    if (!pl.car && near(c.x, c.z, 3.2)) {
      if (E.locked) out.push({ label: 'PICK THE CAR LOCK', pri: 6, fn: () => { E.picking = true; lockMeter('PICK THE LOCK: PRESS ACTION IN THE GOLD'); } });
      else if (E.chained) out.push({ label: 'CUT THE CHAIN', pri: 6, fn: () => { pl.hold = { label: 'CUTTING THE CHAIN', t: 0, dur: pry(5), x: c.x, z: c.z, r: 3.4, onFoot: true, done: () => { E.chained = false; Snd.sfx('pinfail'); toast('CHAIN\'S OFF', '#7dff8a'); }, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') }; } });
      else if (E.keys === false) out.push({ label: 'LOCKED. THE VALET HAS THE KEYS', pri: 6, fn: () => Snd.sfx('deny') });
    }
    if (E.valet && E.keys === false && !pl.car && !E.valet.dead && near(E.valet.x, E.valet.z, 2.4)) {
      out.push({ label: 'BRIBE THE VALET FOR THE KEYS ($500)', pri: 6, fn: () => { if (!pay(500)) { toast('NOT ENOUGH MONEY', '#ff6a6a'); Snd.sfx('deny'); return; } E.keys = true; Snd.sfx('cash'); toast('VALET: "I NEVER SAW YOU."', '#7dff8a'); } });
      out.push({ label: 'ROUGH HIM UP FOR THE KEYS', pri: 5.5, fn: () => { E.keys = true; E.valet.noFlee = false; E.valet.state = 'handsup'; E.valet.t2 = 1.2; crime('mug', E.valet.x, E.valet.z); setHeat(Math.max(G.heat, 1)); Snd.sfx('scream', 0.6); toast('GOT THE KEYS', '#ffd23a'); } });
    }
    const sp = chopSpot();
    if (pl.car === c && dist2(c.x, c.z, sp.x, sp.z) < 49) {
      if (heatLevel() >= 1 && !E.S.hotOk) out.push({ label: NAMES.chop + ': "NOT WHILE IT\'S HOT. LOSE THE COPS."', pri: 6, fn: () => Snd.sfx('deny') });
      else out.push({ label: 'DELIVER THE CAR', pri: 6, fn: () => deliver(M, E) });
    }
    return out;
  },
  update(M, dt) {
    const E = M.list[M.i]; if (!E) return;
    M.left -= dt;
    if (M.left <= 0) { finishOrder(M, true); return; }
    const c = E.car;
    // the car lock meter (driveway)
    const m = G.hud.meter;
    if (m && m.kind === 'carlock') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= m.need) { G.hud.meter = null; G.actionLock = false; E.locked = false; toast('UNLOCKED', '#7dff8a'); } }
        else { m.hits = Math.max(0, m.hits - 1); Snd.sfx('pinfail'); m.zone = newZone(0.17); toast('PIN SLIPPED', '#ff6a6a'); G.heat = Math.min(0.9, G.heat + 0.2); }
      }
      if (!near(c.x, c.z, 4)) { G.hud.meter = null; G.actionLock = false; }
    }
    // you can't drive off until it's unlocked / unchained / you have the keys
    if (G.player.car === c && (E.locked || E.chained || E.keys === false)) { exitCar(true); toast(E.chained ? 'IT\'S CHAINED UP' : E.locked ? 'IT\'S LOCKED' : 'NO KEYS', '#ff6a6a'); }
    if (E.S.update) E.S.update(M, E, dt);
    if (c.dead || c.burning > 0 || c.hp < c.hpMax * 0.4) { E.why = c.dead || c.burning > 0 ? 'WRECKED (DESTROYED)' : 'WRECKED (UNDER 40%)'; toast('YOU WRECKED IT (UNDER 40%). NOTHING FOR THAT ONE', '#ff6a6a'); E.failed = true; nextCar(M); return; }
    if (!E.warned && c.hp < c.hpMax * 0.55) { E.warned = true; Snd.sfx('deny'); toast('CAR\'S GETTING WRECKED! UNDER 40% AND IT\'S WORTHLESS', '#ff3a3a'); }
    // the valet's dead before you got the keys: they're on him
    if (E.valet && E.valet.dead && E.keys === false && !E.keyDrop) { E.keyDrop = dropCash(E.valet.x + 0.6, E.valet.z, 0, { env: true, label: 'GOT THE KEYS', onPick: () => { E.keys = true; toast('GOT THE KEYS', '#ffd23a'); } }); toast('THE KEYS ARE ON HIM', '#ffd23a'); }
    if (G.player.car !== c && (E.taken || E.S === SCEN.moving)) moveMark(M.mark, c.x, c.z);
    if (G.player.car === c) G.hud.carHp = c.hp / c.hpMax;
    const mm = Math.floor(Math.max(0, M.left) / 60), ss = String(Math.floor(Math.max(0, M.left) % 60)).padStart(2, '0');
    obj(M, 'CAR ' + (M.i + 1) + '/3 · ' + mm + ':' + ss + ' LEFT · ' + E.S.name + ': ' + (G.player.car === c ? 'DELIVER IT TO ' + NAMES.chop + (E.minHp ? ' (KEEP IT OVER 80%)' : ' (KEEP IT OVER 40%)') : E.keyDrop && E.keys === false ? 'GRAB THE KEYS OFF THE VALET' : E.tag || E.S.hint));
  },
  cleanup(M) { G.hud.carHp = null; G.hud.meter = null; G.actionLock = false; if (M && M.list) M.list.forEach(dropKeys); },
};
const dropKeys = E => { if (E && E.keyDrop) { E.keyDrop.onPick = null; E.keyDrop.t = 999; E.keyDrop = null; } };   // unpicked valet keys fade out
function nextCar(M) {
  dropMark(M.mark); M.mark = null; G.hud.carHp = null; dropKeys(M.list[M.i]);
  M.i++;
  if (M.i >= M.list.length) { finishOrder(M, false); return; }
  const E = M.list[M.i]; E.S.setup(M, E);
  M.mark = addMark(E.car.x, E.car.z);
  if (M.i > 0) toast('NEXT CAR: ' + E.S.name, '#ffd23a');
}
function deliver(M, E) {
  const c = E.car, k = c.hp / c.hpMax;
  exitCar(true); removeCar(c); E.car = null;
  let pay = Math.round(payOf(CAR_PAY) * E.mult * Math.min(1, k + 0.15) / 10) * 10;
  if (E.minHp && k < E.minHp) { pay = 0; E.why = 'SCRATCHED (UNDER 80%)'; toast(NAMES.chop + ': "SCRATCHED. THE BUYER WON\'T TAKE IT."', '#ff6a6a'); }
  else { M.delivered++; toast('DELIVERED +' + fmt$(pay), '#7dff8a'); Snd.sfx('cash'); }
  E.paid = pay; M.paid += pay; G.save.cash += pay;
  if (heatLevel() >= 1 && E.S.hotOk) setHeat(0);   // he kills the tracker
  nextCar(M);
}
function finishOrder(M, timedOut) {
  if (M.ended) return;
  const all = M.delivered === 3, bonus = all ? payOf(ORDER_BONUS) : 0;
  if (!M.delivered) { MX.fail(M, timedOut ? 'OUT OF TIME. THE BUYER WALKED.' : 'NOTHING DELIVERED. THE BUYER WALKED.'); return; }
  const rows = M.list.map((E, i) => ['CAR ' + (i + 1) + ': ' + E.S.name, E.paid ? fmt$(E.paid) : E.why || (i > M.i || (i === M.i && timedOut) ? 'NOT DELIVERED (OUT OF TIME)' : 'NOTHING')]);
  rows.push(['FULL ORDER BONUS', all ? fmt$(bonus) : timedOut ? 'NO (OUT OF TIME)' : 'NO']);
  MX.complete(M, { cash: bonus, paid: M.paid + bonus, rows, partial: all ? null : M.delivered + ' OF 3 CARS DELIVERED' });
}

// ---------------------------------------------------------------- COLLECTIONS (crew job)
const collections = {
  id: 'collections', giver: 'boss',
  brief: () => [['boss', pick(['Three people owe me. Today they pay.', 'I got three names. Bring me what they owe.', 'Collect. How is your business. Don\'t come back light.'])]],
  start(M) {
    M.got = 0; M.d = [];
    const loops = CITY.loops.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    for (const l of loops) {
      const e = irand(0, 3), a = l[e], b = l[(e + 1) % 4], k = rand(0.3, 0.7);
      const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
      const p = own(M, addPerson('debtor', x, z, randomLook(), { state: 'stand', home: [x, z], mission: true, noDespawn: true, cash: 0 }));
      p.noFlee = true; p.faceP = true;
      M.d.push({ p, mark: addMark(x, z, 0xff8a2a), done: false, run: false });
    }
    obj(M, 'COLLECT FROM 3 PEOPLE (0/3)');
    M.pay = payOf(600);
  },
  actions(M) {
    if (G.hud.meter) return [];
    for (const d of M.d) { if (d.done || d.run || d.p.dead) continue; if (!G.player.car && near(d.p.x, d.p.z, 2.4)) return [{ label: 'LEAN ON THEM', pri: 5, fn: () => startLean(M, d) }]; }
    const bar = CITY.places.bar;
    if (M.got >= 3 && !G.player.car && near(bar.x, bar.z, 3)) return [{ label: 'HAND OVER THE MONEY', pri: 5, fn: () => MX.complete(M, { cash: M.pay, lines: [['boss', pick(['All of it? Huh. Here\'s your cut.', 'Good. Here\'s yours. Don\'t spend it all on sneakers.'])]] }) }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'lean') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('punch'); G.shake = 0.15; m.zone = newZone(0.2); m.speed += 0.25; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; const d = m.d; d.done = true; dropMark(d.mark); M.got++; Snd.sfx('cash'); toast('THEY PAID (' + M.got + '/3)', '#7dff8a'); afterGot(M); } }
        else { G.hud.meter = null; G.actionLock = false; const d = m.d; d.run = true; d.p.noFlee = false; d.p.home = null; d.p.state = 'flee'; d.p.flee = 30; d.p.fx = G.player.x; d.p.fz = G.player.z; toast('THEY BOLTED! KNOCK THEM DOWN', '#ff6a6a'); Snd.sfx('deny'); }
      }
      if (G.hud.meter && !near(m.d.p.x, m.d.p.z, 3.5)) { G.hud.meter = null; G.actionLock = false; }
    }
    for (const d of M.d) {
      if (d.done) continue;
      if ((d.p.dead || d.p.knock > 0) && !d.dropped) {
        d.dropped = true; d.p.knock = Math.max(d.p.knock, 2.5);
        dropMark(d.mark); d.mark = null;
        dropCash(d.p.x + 0.6, d.p.z, 0, { env: true, label: 'GOT THE ENVELOPE', onPick: () => { d.done = true; M.got++; toast('COLLECTED (' + M.got + '/3)', '#7dff8a'); afterGot(M); } });
      }
      if (d.mark && d.run) moveMark(d.mark, d.p.x, d.p.z);
    }
    if (M.got < 3) G.hud.objective = M.objective = 'COLLECT FROM 3 PEOPLE (' + M.got + '/3)';
  },
  cleanup() { G.hud.meter = null; G.actionLock = false; },
};
function startLean(M, d) {
  G.actionLock = true;
  d.p.a = Math.atan2(G.player.x - d.p.x, G.player.z - d.p.z);
  G.hud.meter = { kind: 'lean', wait: 0.3, d, pos: 0, dir: 1, speed: 1.1, zone: newZone(0.24), hits: 0, need: 3, label: 'LEAN ON THEM: PRESS ACTION IN THE RED', col: '#ff3a3a' };
  MX.say([['player', pick(['Pay up. Now.', NAMES.boss + ' sent me. You know why.', 'We can do this easy or we can do this ugly.'])], ['debtor', pick(['I-I just need another week!', 'Whoa, whoa. Who even are you?', 'Tell ' + NAMES.boss + ' I\'m good for it!'])]]);
}
function afterGot(M) { if (M.got >= 3) { const b = CITY.places.bar; M.barMark = addMark(b.x, b.z); obj(M, 'BRING THE MONEY TO ' + NAMES.bar); } }

// ---------------------------------------------------------------- PHARMACY BREAK-IN (crew job, night)
const pharmacy = {
  id: 'pharmacy', giver: 'fixer', night: true,
  brief: () => [['fixer', pick(['Pharmacy downtown, after close. Pills move faster than cash.', 'Same pharmacy, new guard. Bring something louder than a pistol.'])]],
  start(M) {
    waitForDark();
    M.ph = CITY.places.pharmacy; M.mark = addMark(M.ph.x, M.ph.z); M.stage = 0;
    obj(M, 'PICK THE LOCK ON THE PHARMACY DOOR');
    M.pay = payOf(300); M.pills = 8 + Math.floor(G.save.level / 2);
  },
  actions(M) {
    if (G.hud.meter) return [];
    if (M.stage === 0 && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'PICK THE LOCK', pri: 5, fn: () => { G.actionLock = true; G.hud.meter = { kind: 'pick', wait: 0.3, pos: 0, dir: 1, speed: 0.9, zone: newZone(0.16), hits: 0, need: picks(), label: 'PICK THE LOCK: PRESS ACTION IN THE GOLD', col: '#ffd23a' }; } }];
    if (M.stage === 1 && !G.inside && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'GO BACK INSIDE', pri: 5, fn: () => enterPharmacy(M) }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'pick') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= m.need) { G.hud.meter = null; G.actionLock = false; M.stage = 1; toast('YOU\'RE IN', '#7dff8a'); enterPharmacy(M); } }
        else { m.hits = Math.max(0, m.hits - 1); Snd.sfx('pinfail'); G.heat = Math.min(0.9, G.heat + 0.25); m.zone = newZone(0.16); toast('PIN SLIPPED', '#ff6a6a'); }
      }
      if (!near(M.ph.x, M.ph.z, 3.5)) { G.hud.meter = null; G.actionLock = false; }
    }
    if (M.stage === 2 && !G.inside) {
      M.t += dt;
      if (M.t > 1.5 && !M.said) { M.said = true; forceRival(M.ph.x, M.ph.z); MX.say([['rival', pick(['A pharmacy. At two in the morning. Really?', 'You again. Put the bag down.'])]]); }
      if (M.said) getAway(M, M.pay, { product: { pills: M.pills } });
    }
  },
  cleanup() { G.hud.meter = null; G.actionLock = false; },
};
function enterPharmacy(M) {
  obj(M, 'GRAB THE STOCK AT THE COUNTER. WATCH OUT FOR THE GUARD.');
  const rm = ROOMS.pharmacy; dropMark(M.inMark); M.inMark = addMark(rm.ox + rm.stock[0], rm.oz + rm.stock[1]);
  enterRoom('pharmacy', M.ph, { closed: true, dim: true, guards: 2, stock: { label: 'GRAB THE STOCK', hold: 'CLEANING OUT THE SHELVES', dur: 5, done: () => grabbed(M) }, onExit: () => { dropMark(M.inMark); M.inMark = null; } });
}
function grabbed(M) { dropMark(M.mark); dropMark(M.inMark); M.inMark = null; M.stage = 2; M.t = 0; buildingAlarm(); toast('GOT THE STOCK', '#7dff8a'); setHeat(3); obj(M, 'GET OUT. LOSE THE HEAT.'); }

// ---------------------------------------------------------------- THE BUY (crew job: it's a setup)
const deal = {
  id: 'deal', giver: 'boss',
  brief: () => [['boss', pick(['Big buy at the old warehouse. ' + NAMES.fixer + ' carries the money, you watch his back.', 'Another buy at the warehouse. Last time went sideways. Don\'t let it.'])]],
  start(M) {
    const w = M.w = CITY.places.warehouse;
    M.fixer = own(M, addPerson('npc', w.x + 1.5, w.z + 2, { gender: 'm', skin: '#7a4a2a', hair: 'buzz', hairCol: '#1a1410', shirt: '#2a2a2e', top: 'track', pants: '#1a1a1e', neck: 'chain' }, { state: 'stand', home: [w.x + 1.5, w.z + 2], mission: true, noDespawn: true }));
    M.fixer.invuln = true; M.fixer.noFlee = true; M.fixer.faceP = true;
    M.mark = addMark(w.x, w.z); M.stage = 0;
    obj(M, 'MEET ' + NAMES.fixer + ' AT THE OLD WAREHOUSE');
    M.pay = payOf(4000); M.n = 4 + Math.min(4, Math.floor(G.save.level / 6));
  },
  update(M, dt) {
    const w = M.w;
    if (M.stage === 0 && near(w.x, w.z, 5) && !G.player.car) {
      if (heatLevel() >= 1) { obj(M, 'YOU BROUGHT COPS. LOSE THE HEAT FIRST'); return; }
      M.stage = 1; dropMark(M.mark); M.noHeat = true; G.noCops = true;
      MX.say([['fixer', 'They\'re late. They\'re never late.']], () => {
        M.gang = [];
        for (let i = 0; i < M.n; i++) {
          const a = (i / M.n) * Math.PI - Math.PI / 2 + (w.a || 0);
          const x = w.x + Math.sin(a) * 16 + rand(-2, 2), z = w.z + Math.cos(a) * 16 + rand(-2, 2);
          const g = own(M, addPerson('gang', x, z, GANG_LOOK(), { mission: true, noDespawn: true, weapon: i % 3 === 2 ? 'smg' : 'pistol', cash: irand(40, 120) }));
          g.enemy = true; g.home = [x, z]; M.gang.push(g);
        }
        MX.say([['gang', 'Change of plans. We take the money AND the product.'], ['fixer', 'It\'s a setup!']], () => { M.stage = 2; M.gang.forEach(g => { g.aggro = true; }); M.fixer.home = [w.door.x + Math.sin(w.a) * 0.6, w.door.z + Math.cos(w.a) * 0.6]; });
      });
    }
    if (M.stage === 2) {
      const left = M.gang.filter(g => !g.dead).length;
      obj(M, 'DEAL WITH THE SETUP (' + (M.n - left) + '/' + M.n + ')');
      if (left === 0) {
        M.stage = 3; M.noHeat = false; G.noCops = false;
        Snd.sfx('alarm'); setHeat(4); forceRival(w.x, w.z);
        MX.say([['fixer', 'Sirens. Take the product and split up. GO!']]);
        obj(M, 'GET AWAY WITH THE PRODUCT. LOSE THE HEAT.');
      }
    }
    if (M.stage === 3) getAway(M, M.pay, { product: { weed: 10, pills: 6 } });
  },
  cleanup() { G.noCops = false; },
};

// ---------------------------------------------------------------- ARMORED TRUCK
// The truck leaves the depot in Hunter Park and drives the city. Wreck it enough to stop it (ram it, shoot it),
// deal with the guards, then crack the back. Don't blow it up: the cash burns.
const SECURITY_LOOK = () => ({ gender: 'm', skin: pick(['#f1c9a5', '#c68a5e', '#7a4a2a', '#e0ac82']), hair: 'short', hairCol: '#1a1410', shirt: '#5a6a5a', pants: '#2a302a', hat: 'cap', capCol: '#3a443a' });
const armored = {
  id: 'armored', giver: 'fixer',
  brief: () => [['fixer', pick(['Armored truck just left the depot in ' + NAMES.docks + '. Stop it, crack it, don\'t torch it.', 'Payroll truck. Guards with guns. Ram it till it quits, then it\'s ours.'])]],
  start(M) {
    const dp = CITY.places.depot, sp = roadSpotNear(dp.x, dp.z, 10, 60) || roadSpotNear(G.player.x, G.player.z, 80, 200);
    M.truck = own(M, addCar('armored', sp[0], sp[1], sp[2], { ai: 'traffic', color: '#5a6a5a', mission: true, noDespawn: true, driverLook: SECURITY_LOOK() }));
    M.truck.soft = true;   // you have to wreck this one: full damage
    M.truck.armored = true; driveTraffic(M.truck);
    M.mark = addMark(M.truck.x, M.truck.z);
    M.pay = irand(20000, 40000); M.stage = 0;
    obj(M, 'FIND THE ARMORED TRUCK AND STOP IT (RAM IT OR SHOOT IT)');
  },
  actions(M) {
    const t = M.truck; if (!t || M.stage !== 2 || G.player.car) return [];
    const [fx, fz] = [Math.sin(t.a), Math.cos(t.a)], bx = t.x - fx * (t.C.len / 2 + 0.8), bz = t.z - fz * (t.C.len / 2 + 0.8);
    if (!near(bx, bz, 2.2)) return [];
    return [{ label: 'CRACK THE BACK DOORS', pri: 5, fn: () => {
      G.player.hold = { label: 'CRACKING THE DOORS', t: 0, dur: pry(6), x: bx, z: bz, r: 2.6, onFoot: true, done: () => {
        M.stage = 3; dropMark(M.mark); Snd.sfx('cash'); toast('THE BAGS ARE YOURS', '#7dff8a');
        setHeat(4); forceRival(t.x, t.z); obj(M, 'GET AWAY WITH THE CASH. LOSE 4 STARS.');
      }, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') };
    } }];
  },
  update(M) {
    const t = M.truck;
    if (t.dead || t.burning > 0) { MX.fail(M, 'THE TRUCK WENT UP. SO DID THE CASH.'); return; }
    if (M.stage === 0) {
      moveMark(M.mark, t.x, t.z);
      const stopped = t.hp <= t.hpMax * 0.6 || t.driver !== 'npc';
      if (stopped) {
        M.stage = 1; t.ai = 'none'; t.v = 0; if (t.driver === 'npc') t.driver = null;
        Snd.sfx('alarm'); setHeat(Math.max(G.heat, 2));
        // the guards pile out
        M.guards = [];
        const n = 2 + (G.save.level >= 20 ? 1 : 0), [rx, rz] = [Math.cos(t.a), -Math.sin(t.a)];
        for (let i = 0; i < n; i++) {
          const side = i % 2 ? 1 : -1, x = t.x + rx * side * (t.C.wid / 2 + 1), z = t.z + rz * side * (t.C.wid / 2 + 1) - Math.cos(t.a) * i;
          const g = own(M, addPerson('gang', x, z, SECURITY_LOOK(), { mission: true, noDespawn: true, weapon: i === 2 ? 'smg' : 'pistol', cash: irand(60, 160) }));
          g.enemy = true; g.aggro = true; g.home = [x, z]; M.guards.push(g);
        }
        obj(M, 'TAKE OUT THE GUARDS (0/' + n + ')');
        MX.say([['gang', 'Robbery! Robbery! Get down!']]);
      }
    }
    if (M.stage === 1) {
      moveMark(M.mark, t.x, t.z);
      const left = M.guards.filter(g => !g.dead).length;
      obj(M, 'TAKE OUT THE GUARDS (' + (M.guards.length - left) + '/' + M.guards.length + ')');
      if (left === 0) { M.stage = 2; obj(M, 'CRACK THE BACK OF THE TRUCK (HOLD ACTION AT THE BACK DOORS)'); }
    }
    if (M.stage === 3) getAway(M, M.pay);
  },
};

// ---------------------------------------------------------------- THE BANK JOB
// Stick up the lobby, drill the vault (the drill only runs while you stand by it), grab the cash, lose 5 stars.
const DRILL_TIME = 40;
const bank = {
  id: 'bank', giver: 'fixer',
  brief: () => [['fixer', pick(['The big one. First Bank in ' + NAMES.hills + '. Lobby first, then the vault. Stay with the drill.', 'You got the drill. Bank\'s got the money. Don\'t walk away from that vault.'])]],
  start(M) {
    M.bk = CITY.places.bank; M.mark = addMark(M.bk.x, M.bk.z); M.stage = 0;
    M.pay = irand(100000, 250000);
    obj(M, 'GO TO THE BANK IN ' + NAMES.hills + ' AND STICK UP THE LOBBY');
  },
  actions(M) {
    const rm = ROOMS.bank;
    if (!G.inside && M.stage === 0 && !G.player.car && near(M.bk.x, M.bk.z, 3)) return [{ label: 'GO INSIDE', pri: 5, fn: () => enterBank(M) }];
    if (!G.inside || G.inside.kind !== 'bank') return [];
    const vx = rm.ox + rm.vault[0], vz = rm.oz - rm.d / 2 + 1.4;
    if (M.stage === 1 && near(vx, vz, 2.4)) return [{ label: 'SET UP THE DRILL', pri: 6, fn: () => { M.stage = 2; M.drill = 0; Snd.sfx('click'); obj(M, 'STAY BY THE DRILL. HOLD OFF THE COPS.'); } }];
    if (M.stage === 3 && near(vx, vz, 2.4)) return [{ label: 'GRAB THE CASH', pri: 6, fn: () => {
      G.player.hold = { label: 'FILLING THE BAGS', t: 0, dur: 5, x: vx, z: vz, r: 2.6, onFoot: true, done: () => {
        M.stage = 4; dropMark(M.inMark); Snd.sfx('cash'); toast('THE VAULT IS EMPTY', '#7dff8a');
        setHeat(5); obj(M, 'GET OUT AND LOSE 5 STARS');
      }, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') };
    } }];
    return [];
  },
  update(M, dt) {
    const rm = ROOMS.bank, vx = rm.ox + rm.vault[0], vz = rm.oz - rm.d / 2 + 1.4;
    if (M.stage === 2) {
      const close = G.inside && G.inside.kind === 'bank' && near(vx, vz, 4);
      if (close) M.drill += dt;
      G.hud.progress = { label: close ? 'DRILLING THE VAULT' : 'DRILL STOPPED: GET BACK TO IT', k: M.drill / DRILL_TIME };
      setHeat(Math.max(G.heat, 3 + 2 * M.drill / DRILL_TIME));
      if (M.drill >= DRILL_TIME) { M.stage = 3; G.hud.progress = null; buildingAlarm(); toast('THE VAULT IS OPEN', '#7dff8a'); obj(M, 'GRAB THE CASH FROM THE VAULT'); }
    }
    if (M.stage === 4) getAway(M, M.pay);
  },
  cleanup() { G.hud.progress = null; },
};
function enterBank(M) {
  const rm = ROOMS.bank;
  M.inMark = addMark(rm.ox + rm.register[0], rm.oz + rm.register[1] + 1.4);
  obj(M, 'STICK UP THE TELLER. KEEP YOUR GUN ON THEM.');
  enterRoom('bank', M.bk, {
    guards: 2 + (G.save.level >= 30 ? 1 : 0),
    onRobbed: () => {
      M.stage = 1; dropMark(M.inMark); M.inMark = addMark(rm.ox + rm.vault[0], rm.oz - rm.d / 2 + 1.4);
      setHeat(Math.max(G.heat, 3)); obj(M, 'GET TO THE VAULT (BACK RIGHT, BEHIND THE TELLERS) AND SET UP THE DRILL');
    },
    onExit: () => {
      dropMark(M.inMark); M.inMark = null;
      if (M.stage >= 1 && M.stage < 4) MX.fail(M, 'YOU LEFT THE VAULT BEHIND');
    },
  });
}

// ================================================================ batch 1: small street jobs (Dec 29 2026)
const clock = t => Math.floor(Math.max(0, t) / 60) + ':' + String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0');
const placeName = P => P.store ? STORE_NAME + ' IN ' + HOOD_NAME[hoodAt(P.x, P.z)] : (P.name || 'SPOT').toUpperCase();
// a sidewalk point on some block loop, between minD and maxD from the player
function walkSpot(minD, maxD, test) {
  const [px, pz] = lis();
  for (let k = 0; k < 80; k++) {
    const l = pick(CITY.loops), e = irand(0, 3), a = l[e], b = l[(e + 1) % 4], t = rand(0.25, 0.75);
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, d = dist(x, z, px, pz);
    if (d >= minD && d <= maxD && (!test || test(x, z))) return { x, z, loop: l };
  }
  const l = pick(CITY.loops); return { x: l[0][0], z: l[0][1], loop: l };
}
const tag = (M, k) => own(M, k);

// ---------------------------------------------------------------- CORNER TAKEOVER (small)
// A crew is selling on one of [BOSS]'s corners: run them off, then hold the corner for 60s on foot while buyers
// walk up and pay 50% over street price. A second crew tries to take it back halfway. Lose any heat, get paid.
const HOLD_TIME = 60;
const corner = {
  id: 'corner', giver: 'boss',
  brief: () => [['boss', pick(['A crew moved onto one of my corners. Move them off. Then stand there a minute so the block sees who runs it.', 'Somebody\'s selling on my corner like I\'m dead. I\'m not dead. Go fix it.'])]],
  start(M) {
    const far = CITY.buyers.filter(b => !near(b.x, b.z, 60) && near(b.x, b.z, 260));
    const b = M.b = pick(far.length ? far : CITY.buyers);
    b.cool = G.t + 1e6; if (b.p && !b.p.dead) { b.p.kind = 'ped'; b.p.home = null; b.p.state = 'walk'; b.p = null; }
    M.n = 3 + (G.save.level >= 6 ? 1 : 0);
    sentries(M, M, M.n, b.x, b.z);
    M.mark = addMark(b.x, b.z, 0xff3a3a);
    M.stage = 0; M.hold = HOLD_TIME; M.pay = payOf(1200); M.buyT = 3; M.waved = false;
  },
  update(M, dt) {
    const b = M.b;
    if (M.stage === 0) {
      const left = M.crew.filter(g => !g.dead).length;
      obj(M, 'TAKE THE CORNER IN ' + HOOD_NAME[b.hood] + ': RUN OFF THE CREW (' + (M.n - left) + '/' + M.n + ')');
      if (left === 0) { M.stage = 1; MX.say([['boss', 'Corner\'s mine again. Stand on it. Let the buyers come.']]); }
      return;
    }
    if (M.stage === 1) {
      const pl = G.player, on = !pl.car && near(b.x, b.z, 14);
      if (on) M.hold -= dt;
      obj(M, on ? 'HOLD THE CORNER: ' + Math.ceil(M.hold) + 'S. SELL TO THE BUYERS (+50%)' : 'GET BACK ON THE CORNER (ON FOOT) · ' + Math.ceil(M.hold) + 'S LEFT');
      // buyers walk up; each one pays 50% over the corner price for the first sale
      M.buyT -= dt;
      if (on && M.buyT <= 0 && G.peds.filter(p => p.cornerBuyer && !p.dead && p.kind === 'buyer').length < 3) {
        M.buyT = rand(6, 9);
        const a = rand(0, Math.PI * 2), x = b.x + Math.sin(a) * 18, z = b.z + Math.cos(a) * 18, a2 = rand(0, Math.PI * 2);
        const p = tag(M, addPerson('buyer', x, z, Object.assign(randomLook(), { top: 'hoodie' }), { state: 'stand', home: [b.x + Math.sin(a2) * 2.5, b.z + Math.cos(a2) * 2.5], mission: true, noDespawn: true }));
        p.hood = b.hood; p.faceP = true; p.cornerBuyer = true;
        // your corner, your rules: they want whatever you're holding (or what the hood wants) and pay 50% more
        p.want = DRUG_KEYS.find(k => G.save.product[k] > 0) || wantFor(b.hood); p.settles = true; p.priceMul = 1.5;
      }
      // halfway: another crew wants it back
      if (!M.waved && M.hold <= HOLD_TIME / 2) {
        M.waved = true; MX.say([['gang', 'That\'s OUR corner!']]);
        for (let i = 0; i < 2 + (G.save.level >= 8 ? 1 : 0); i++) { const a = rand(0, Math.PI * 2), g = tag(M, addPerson('gang', b.x + Math.sin(a) * 26, b.z + Math.cos(a) * 26, GANG_LOOK(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; }
      }
      if (M.hold <= 0) { M.stage = 2; dropMark(M.mark); toast('THE CORNER\'S YOURS', '#7dff8a'); for (const p of G.peds) if (p.cornerBuyer && p.kind === 'buyer') { p.kind = 'ped'; p.home = null; p.state = 'walk'; } }
      return;
    }
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    getAway(M, M.pay, { lines: [['boss', pick(['Good. Nobody sells there without asking me now.', 'That\'s how you hold a corner.'])]] });
  },
  cleanup(M) { if (M.b) M.b.cool = G.t + 60; },
};

// ---------------------------------------------------------------- GETAWAY DRIVER (small)
// A crew just hit a corner store. Get any car to them within 2 minutes; they pile in and the cops are on you (2 stars).
// Lose the cops, then drop them at the safe spot across town. Wreck the car with them in it and the job's over.
const getaway = {
  id: 'getaway', giver: 'fixer',
  brief: () => [['fixer', pick(['My boys are inside a Day n Nite right now. Their driver flaked. You\'re the driver.', 'Crew\'s hitting a store. They need wheels in two minutes or they\'re walking to jail.'])]],
  start(M) {
    const st = CITY.stores.filter(P => !near(P.x, P.z, 70) && near(P.x, P.z, 240));
    const P = M.P = pick(st.length ? st : CITY.stores), a = P.a || 0;
    M.crew = [];
    for (let i = 0; i < 3; i++) {
      const x = P.x + Math.sin(a) * 1.5 + Math.cos(a) * (i - 1) * 1.3, z = P.z + Math.cos(a) * 1.5 - Math.sin(a) * (i - 1) * 1.3;
      const p = tag(M, addPerson('npc', x, z, Object.assign(GANG_LOOK(), { hat: 'beanie', capCol: '#111' }), { state: 'stand', home: [x, z], mission: true, noDespawn: true, weapon: 'pistol' }));
      p.noFlee = true; p.faceP = true; p.invuln = false; M.crew.push(p);
    }
    M.mark = addMark(P.x, P.z); M.wait = 120; M.stage = 0; M.pay = payOf(1500);
  },
  update(M, dt) {
    const pl = G.player, c = pl.car;
    if (M.stage === 0) {
      M.wait -= dt;
      if (M.crew.some(p => p.dead)) { MX.fail(M, 'ONE OF THE CREW GOT HIT'); return; }
      if (M.wait <= 0) { MX.fail(M, 'TOO SLOW. THE CREW GOT PINCHED'); return; }
      obj(M, (c ? 'PICK UP THE CREW AT ' : 'GET A CAR. PICK UP THE CREW AT ') + placeName(M.P) + ' · ' + clock(M.wait));
      if (c && !c.dead && Math.abs(c.v) < 4 && near(M.P.x, M.P.z, 8)) {
        M.car = c; M.stage = 1; c.noDespawn = true;
        for (const p of M.crew) { p.car = c; p.m.root.visible = false; }
        dropMark(M.mark); Snd.sfx('door'); setHeat(Math.max(G.heat, 2));
        MX.say([['gang', pick(['GO GO GO!', 'DRIVE! They hit the alarm!', 'Floor it!'])]]);
        const far = CITY.parking.filter(sp => dist(sp.x, sp.z, c.x, c.z) > 220 && hoodAt(sp.x, sp.z) !== hoodAt(c.x, c.z));
        M.drop = pick(far.length ? far : CITY.parking); M.mark = addMark(M.drop.x, M.drop.z);
      }
      return;
    }
    if (M.stage === 1) {
      const k = M.car;
      if (k.dead || k.burning > 0) { MX.fail(M, 'THE CAR BLEW UP WITH THE CREW IN IT'); return; }
      if (pl.car === k) G.hud.carHp = k.hp / k.hpMax; else G.hud.carHp = null;
      const hot = heatLevel() >= 1;
      // out of the car: the marker shows where you left it (and the crew)
      if (pl.car !== k) moveMark(M.mark, k.x, k.z); else if (M.mark.x !== M.drop.x || M.mark.z !== M.drop.z) moveMark(M.mark, M.drop.x, M.drop.z);
      obj(M, pl.car !== k ? 'GO BACK TO THE CAR (MARKED). THE CREW IS WAITING IN IT' : hot ? 'LOSE THE COPS. DON\'T LEAD THEM TO THE DROP' : 'DROP THE CREW AT THE SAFE SPOT');
      if (pl.car === k && !hot && Math.abs(k.v) < 4 && dist2(k.x, k.z, M.drop.x, M.drop.z) < 64) {
        M.stage = 2;
        const [rx, rz] = [Math.cos(k.a), -Math.sin(k.a)];
        M.crew.forEach((p, i) => { p.car = null; p.x = k.x + rx * (i % 2 ? 1.8 : -1.8) + rand(-0.5, 0.5); p.z = k.z + rz * (i % 2 ? 1.8 : -1.8); p.m.root.visible = true; p.home = null; p.kind = 'ped'; p.state = 'walk'; });
        M.owned = M.owned.filter(x => !M.crew.includes(x)); M.crew.forEach(p => { p.mission = false; p.noDespawn = false; });
        MX.complete(M, { cash: M.pay, lines: [['gang', pick(['Smooth. Real smooth. Here\'s your cut.', 'Never doubted you. Okay, I doubted you a little. Here.'])]] });
      }
    }
  },
  cleanup(M) { G.hud.carHp = null; if (M.car) M.car.noDespawn = false; },
};

// ---------------------------------------------------------------- PACKAGE RUN (small)
// Grab [FIXER]'s package, get it to the drop before the clock runs out. Cops have checkpoints on the straight route:
// get within ~11 of one with the package and it's 2 stars. No cops at the drop. Faster = bigger tip.
const package_ = {
  id: 'package', giver: 'fixer',
  brief: () => [['fixer', pick(['Package needs to go across town. Don\'t open it. Don\'t get stopped. Don\'t be late.', 'Little box, big deal. The cops have checkpoints up today. Go around them.'])]],
  start(M) {
    const A = M.A = walkSpot(50, 150);
    const drops = CITY.parking.filter(sp => dist(sp.x, sp.z, A.x, A.z) > 240);
    M.B = pick(drops.length ? drops : CITY.parking);
    M.mark = addMark(A.x, A.z); M.stage = 0; M.pay = payOf(1200);
    M.pk = dropCash(A.x, A.z, 0, { env: true, label: 'GOT THE PACKAGE', onPick: () => {
      M.stage = 1; dropMark(M.mark); M.mark = addMark(M.B.x, M.B.z);
      M.total = M.left = Math.round(Math.min(160, Math.max(70, dist(A.x, A.z, M.B.x, M.B.z) / 7 + 30)));
      M.cps = [];
      // checkpoints near the straight line from here to the drop, at intersections
      for (const t of [0.3, 0.55, 0.8]) {
        const x = A.x + (M.B.x - A.x) * t, z = A.z + (M.B.z - A.z) * t;
        let bi = 0, bj = 0, bd = 1e9;
        for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) { if (!isCorner(i, j)) continue; const d = dist2(roadX(i), roadZ(j), x, z); if (d < bd) { bd = d; bi = i; bj = j; } }
        const cx = roadX(bi), cz = roadZ(bj);
        if (M.cps.some(q => dist2(q.x, q.z, cx, cz) < 400) || dist2(cx, cz, M.B.x, M.B.z) < 900) continue;
        const car = tag(M, addCar('cruiser', cx + 3, cz + 3, Math.PI / 4, { ai: 'parked', mission: true, noDespawn: true }));
        car.lights = true; car.noEnter = true;
        const cop = tag(M, addPerson('npc', cx - 2, cz + 4, COP_LOOK(), { state: 'stand', home: [cx - 2, cz + 4], mission: true, noDespawn: true, weapon: 'pistol' }));
        cop.faceP = true; cop.noFlee = true;
        M.cps.push({ x: cx, z: cz, car, cop, hit: false });
      }
      toast('COPS HAVE CHECKPOINTS ON THE ROUTE. LOOK FOR THE LIGHTS', '#ffd23a');
    } });
  },
  update(M, dt) {
    if (M.stage === 0) { obj(M, 'PICK UP ' + NAMES.fixer + '\'S PACKAGE'); return; }
    M.left -= dt;
    if (M.left <= 0) { MX.fail(M, 'TOO LATE. THE BUYER WALKED'); return; }
    for (const q of M.cps) {
      if (q.hit || q.cop.dead) continue;
      if (near(q.x, q.z, 11)) {
        q.hit = true; setHeat(Math.max(G.heat, 2)); toast('CHECKPOINT! THEY MADE YOU', '#ff6a6a'); Snd.sfx('alarm');
        q.cop.kind = 'cop'; q.cop.home = null; q.cop.mission = false;
        q.car.driver = 'npc'; q.car.ai = 'cop'; q.car.m.head.visible = true; q.car.mission = false; q.car.noEnter = false;
      }
    }
    const hot = heatLevel() >= 1;
    obj(M, (hot ? 'LOSE THE COPS, THEN ' : '') + 'GET THE PACKAGE TO THE DROP · ' + clock(M.left));
    if (!hot && near(M.B.x, M.B.z, G.player.car ? 7 : 4)) {
      const tip = Math.round(M.pay * 0.5 * M.left / M.total / 10) * 10;
      MX.complete(M, { cash: M.pay + tip, rows: [['DELIVERY', fmt$(M.pay)], ['SPEED TIP', tip ? fmt$(tip) : '-']], lines: [['fixer', pick(['Right on time. Here.', 'Didn\'t open it? Good. Don\'t ever.'])]] });
    }
  },
  cleanup(M) { if (M.pk) { const i = G.pickups.indexOf(M.pk); if (i >= 0) { R.scene.remove(M.pk.m); G.pickups.splice(i, 1); } } },
};

// ---------------------------------------------------------------- REPO (small)
// A guy stopped paying on his ride. The lender wants it back: get in (you have the spare key) and bring it to
// [CHOP]'s lot. The owner comes after you in his other car. Pay drops with damage.
const repo = {
  id: 'repo', giver: 'chop',
  brief: () => [['chop', pick(['Guy stopped paying on his ride. Lender wants it back. Here\'s the spare key.', 'Repo job. Easy money, unless he wakes up. He always wakes up.'])]],
  start(M) {
    const sp = freeSpot(inHood('flats', 'hills', 'down'));
    M.car = orderCar(M, {}, sp, G.save.level >= 8 ? 'muscle' : pick(['sedan', 'hatch', 'pickup']));
    M.mark = addMark(sp.x, sp.z); M.stage = 0; M.pay = payOf(1000); M.usesChop = true;
  },
  onEnterCar(M, c) {
    if (c !== M.car) return;
    dropMark(M.mark); const sp = chopSpot(); M.mark = addMark(sp.x, sp.z);
    if (M.stage === 0) {
      M.stage = 1;
      MX.say([['debtor', pick(['HEY! THAT\'S MY CAR!', 'Oh, you\'re DEAD!', 'I PAID! I SWEAR I PAID!'])]]);
      const sp2 = roadSpotNear(c.x, c.z, 25, 60) || [c.x + 20, c.z, 0];
      const ch = M.chaser = tag(M, addCar(pick(['pickup', 'sedan']), sp2[0], sp2[1], sp2[2], { ai: 'script', mission: true, noDespawn: true, driverLook: randomLook() }));
      ch.driver = 'npc'; ch.m.head.visible = true; ch.script = chaseScript; ch.soft = true; ch.giveUp = 140; ch.shooter = G.save.level >= 6;
      ch.onGiveUp = () => toast('HE GAVE UP', '#7dff8a');
      ch.onFoot = k => { const g = tag(M, addPerson('gang', k.x + 2, k.z, randomLook(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(20, 80) })); g.enemy = true; g.aggro = true; };
    }
  },
  onExitCar(M, c) { if (c === M.car && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); } },
  actions(M) {
    const c = M.car, sp = chopSpot();
    if (G.player.car === c && dist2(c.x, c.z, sp.x, sp.z) < 49) {
      if (heatLevel() >= 1) return [{ label: NAMES.chop + ': "NOT WITH COPS ON YOU."', pri: 6, fn: () => Snd.sfx('deny') }];
      return [{ label: 'DROP OFF THE REPO', pri: 6, fn: () => {
        const k = c.hp / c.hpMax, amt = Math.round(M.pay * Math.min(1, k + 0.15) / 10) * 10;
        exitCar(true); removeCar(c); M.car = null;
        MX.complete(M, { cash: amt, rows: [['CAR CONDITION', Math.round(k * 100) + '%']], lines: [['chop', k > 0.8 ? 'Clean. The lender will love you.' : 'It\'s a little bent. You get a little less.']] });
      } }];
    }
    return [];
  },
  update(M, dt) {
    const c = M.car; if (!c) return;
    if (c.dead || c.burning > 0) { MX.fail(M, 'YOU WRECKED THE CAR YOU WERE SUPPOSED TO BRING BACK'); return; }
    if (G.player.car === c) G.hud.carHp = c.hp / c.hpMax; else G.hud.carHp = null;
    obj(M, M.stage === 0 ? 'REPO THE CAR (YOU HAVE THE SPARE KEY)' : G.player.car === c ? 'BRING IT TO ' + NAMES.chop + '\'S LOT. KEEP IT IN ONE PIECE' : 'GET BACK IN THE REPO');
  },
  cleanup(M) { G.hud.carHp = null; },
};

// ---------------------------------------------------------------- SNITCH HUNT (small)
// Someone in a crowd around one block is about to talk to [RIVAL]. You get his hat + jacket. Find him before the
// clock runs out. Get close and he bolts: knock him down or take him out. Other people in the crowd match half the
// description, so look carefully. Lose any heat after.
const SN_HATS = [{ n: 'RED CAP', hat: 'cap', c: '#d42020' }, { n: 'WHITE CAP', hat: 'cap', c: '#eeeeee' }, { n: 'YELLOW BEANIE', hat: 'beanie', c: '#e8c030' }, { n: 'GREEN BEANIE', hat: 'beanie', c: '#2a9a3a' }];
const SN_TOPS = [{ n: 'ORANGE HOODIE', top: 'hoodie', c: '#e87a1a' }, { n: 'PURPLE HOODIE', top: 'hoodie', c: '#7a3ac8' }, { n: 'SKY BLUE TRACK JACKET', top: 'track', c: '#5ab4f0' }, { n: 'PINK HOODIE', top: 'hoodie', c: '#f07ab4' }];
const snitch = {
  id: 'snitch', giver: 'fixer',
  brief: (M) => [['fixer', 'Somebody\'s about to sit down with ' + NAMES.rival + '. I know what he\'s wearing. That\'s all I know.']],
  start(M) {
    const A = walkSpot(80, 220);
    const H = pick(SN_HATS), Tp = pick(SN_TOPS);
    M.desc = H.n + ', ' + Tp.n; M.left = 180; M.stage = 0;
    const look = (h, t) => Object.assign(randomLook(), { hat: h ? h.hat : null, capCol: h ? h.c : null, top: t ? t.top : pick([null, 'leather']), shirt: t ? t.c : pick(['#3a3a3e', '#e8e8e8', '#1a3a6a', '#6a1a1a']) });
    const crowd = [[H, null], [H, null], [null, Tp], [null, Tp], [pick(SN_HATS.filter(x => x !== H)), Tp], [H, pick(SN_TOPS.filter(x => x !== Tp))], [null, null], [null, null], [null, null]];
    const L = A.loop, pt = () => { const e = irand(0, 3), a = L[e], b = L[(e + 1) % 4], t = rand(0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    for (const [h, t] of crowd) { const [x, z] = pt(); const p = tag(M, addPerson('ped', x, z, look(h, t), { mission: true, noDespawn: true })); p.loop = L; p.li = irand(0, 3); }
    const [x, z] = pt(); const s = M.s = tag(M, addPerson('ped', x, z, look(H, Tp), { mission: true, noDespawn: true, cash: irand(30, 90) }));
    s.loop = L; s.li = irand(0, 3); s.walkSpd = 1.4;
    M.cx = (L[0][0] + L[2][0]) / 2; M.cz = (L[0][1] + L[2][1]) / 2;
    M.mark = addMark(M.cx, M.cz); M.pay = payOf(1400);
    toast('HE\'S WALKING AROUND THIS BLOCK: ' + M.desc, '#ffd23a');
  },
  update(M, dt) {
    const s = M.s, pl = G.player;
    if (M.stage < 2) {
      M.left -= dt;
      if (M.left <= 0) { MX.fail(M, 'HE TALKED. ' + NAMES.rival + ' KNOWS EVERYTHING NOW'); return; }
    }
    if (M.stage === 0) {
      obj(M, 'FIND THE SNITCH: ' + M.desc + ' · ' + clock(M.left));
      const d = dist(s.x, s.z, pl.car ? pl.car.x : pl.x, pl.car ? pl.car.z : pl.z);
      if (d < (pl.car ? 12 : 7) || s.dead || s.knock > 0 || s.state === 'flee' || s.state === 'handsup') {
        M.stage = 1; dropMark(M.mark); M.mark = addMark(s.x, s.z, 0xff3a3a);
        toast('HE MADE YOU. HE\'S RUNNING!', '#ff6a6a'); Snd.sfx('scream', 0.6);
      }
      return;
    }
    if (M.stage === 1) {
      if (s.dead || s.knock > 0) {
        M.stage = 2; dropMark(M.mark); M.mark = null;
        MX.say([['player', s.dead ? '...' : pick(['You didn\'t see me. You don\'t know me. Keep it that way.', 'Talk to the cops again and I\'ll be back.'])]]);
        return;
      }
      s.state = 'flee'; s.flee = Math.max(s.flee || 0, 3); s.fx = pl.car ? pl.car.x : pl.x; s.fz = pl.car ? pl.car.z : pl.z;
      moveMark(M.mark, s.x, s.z);
      if (!near(s.x, s.z, 120)) { MX.fail(M, 'HE GOT AWAY'); return; }
      obj(M, 'TAKE HIM DOWN BEFORE HE GETS AWAY · ' + clock(M.left));
      return;
    }
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    getAway(M, M.pay, { lines: [['fixer', pick(['He won\'t be talking. Good work.', 'Problem solved. Here.'])]] });
  },
};

// ================================================================ batch 2: mid street jobs (Dec 29 2026)
export const hold = (label, dur, x, z, r, done) => { G.player.hold = { label, t: 0, dur, x, z, r, onFoot: true, done, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') }; };
// businesses with a room that you don't own (racket + insurance targets)
// is there anything left to hit? (you never shake down or trash your own businesses)
export const jobAvail = id => id === 'racket' || id === 'insurance' ? bizTargets().length > 0 : true;
const bizTargets = () => Object.keys(BUSINESSES).concat(Object.keys(ROB_BIZ)).filter(id => CITY.places[id] && ROOMS[id] && !G.save.biz[id] && !(BUSINESSES[id] || ROB_BIZ[id]).mall);
const bizDef = id => BUSINESSES[id] || ROB_BIZ[id];
const bizName = id => bizDef(id).name;
// what a shaken-down owner pays a week: the rob-only places by their size, the ones you could buy a flat rate
const weekOf = id => payOf(ROB_BIZ[id] ? ROB_BIZ[id].racket : 1800);
// the damage meter for the jobs where you wreck a place
const dmgBar = (got, goal) => { G.hud.progress = { label: 'DAMAGE ' + fmt$(got) + ' OF ' + fmt$(goal), k: got / goal, top: true }; };

// ---------------------------------------------------------------- TRUCK HIJACK (mid)
// A box truck drives the city. Carjack it, or wreck it enough that the driver bails. The driver calls it in (1 star);
// from Lv 10 an escort car comes after you. Bring it to the old warehouse in Hunter Park with no heat. Pay x condition.
const hijack = {
  id: 'hijack', giver: 'fixer',
  brief: () => [['fixer', pick(['Delivery truck, full of flat-screens. It does the same loop every day. Today it doesn\'t finish.', 'Box truck on its route. What\'s in the back is worth more than the truck. Bring both.'])]],
  start(M) {
    const sp = roadSpotNear(G.player.x, G.player.z, 80, 180) || [CITY.parking[0].x, CITY.parking[0].z, 0];
    const t = M.truck = own(M, addCar('van', sp[0], sp[1], sp[2], { ai: 'traffic', mission: true, noDespawn: true, color: '#e8e8e8', driverLook: randomLook() }));
    t.hp = t.hpMax = 260; t.soft = true; driveTraffic(t);   // soft until it's yours to deliver
    M.mark = addMark(t.x, t.z); M.stage = 0; M.pay = payOf(5000); M.usesChop = true;
    M.W = CITY.places.warehouse;
  },
  onEnterCar(M, c) {
    if (c !== M.truck) return;
    c.soft = false;
    dropMark(M.mark); M.mark = addMark(M.W.x, M.W.z);
    if (M.stage === 0) {
      M.stage = 1; setHeat(Math.max(G.heat, 1)); toast('THE DRIVER CALLED IT IN', '#ff6a6a');
      if (G.save.level >= 10) {
        const sp = roadSpotNear(c.x, c.z, 30, 70) || [c.x + 25, c.z, 0];
        const e = own(M, addCar('sedan', sp[0], sp[1], sp[2], { ai: 'script', mission: true, noDespawn: true, color: '#1e2228', driverLook: SECURITY_LOOK() }));
        e.driver = 'npc'; e.m.head.visible = true; e.script = chaseScript; e.giveUp = 160; e.shooter = true; e.soft = true;
        e.onGiveUp = () => toast('THE ESCORT GAVE UP', '#7dff8a');
        e.onFoot = k => { for (let i = 0; i < 2; i++) { const g = own(M, addPerson('gang', k.x + (i ? 2 : -2), k.z, SECURITY_LOOK(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; } };
        toast('AN ESCORT CAR IS COMING', '#ff6a6a');
      }
    }
  },
  onExitCar(M, c) { if (c === M.truck && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); } },
  actions(M) {
    const t = M.truck, W = M.W;
    if (G.player.car === t && dist2(t.x, t.z, W.x, W.z) < 100) {
      if (heatLevel() >= 1) return [{ label: NAMES.fixer + ': "NOT WITH COPS ON YOU."', pri: 6, fn: () => Snd.sfx('deny') }];
      return [{ label: 'DELIVER THE TRUCK', pri: 6, fn: () => {
        const k = t.hp / t.hpMax, amt = Math.round(M.pay * Math.min(1, k + 0.2) / 10) * 10;
        exitCar(true); removeCar(t); M.truck = null;
        MX.complete(M, { cash: amt, rows: [['TRUCK CONDITION', Math.round(k * 100) + '%']], lines: [['fixer', k > 0.7 ? 'Not a scratch on the boxes. Beautiful.' : 'Half of these are cracked. You get half the love.']] });
      } }];
    }
    return [];
  },
  update(M, dt) {
    const t = M.truck; if (!t) return;
    if (t.dead || t.burning > 0) { MX.fail(M, 'THE TRUCK\'S GONE UP IN SMOKE. SO IS THE CARGO'); return; }
    if (M.stage === 0 && t.driver === 'npc' && t.hp < t.hpMax * 0.7) { const d = ejectDriver(t, true); if (d) { d.mission = false; } toast('THE DRIVER BAILED', '#7dff8a'); }
    if (G.player.car !== t) moveMark(M.mark, t.x, t.z);
    if (G.player.car === t) G.hud.carHp = t.hp / t.hpMax; else G.hud.carHp = null;
    obj(M, M.stage === 0 ? 'HIJACK THE DELIVERY TRUCK (CARJACK IT, OR RAM IT UNTIL HE BAILS)' : G.player.car === t ? (heatLevel() ? 'LOSE THE COPS, THEN ' : '') + 'BRING THE TRUCK TO THE OLD WAREHOUSE IN ' + HOOD_NAME[hoodAt(M.W.x, M.W.z)] : 'GET BACK IN THE TRUCK');
  },
  cleanup() { G.hud.carHp = null; },
};

// ---------------------------------------------------------------- STREET RACE (mid)
// $500 entry. Meet at the start in a car; 3 racers line up. 3-2-1, then 6 checkpoints across the city. 1st takes the pot,
// 2nd gets a little, 3rd or 4th loses the entry.
const RACE_ENTRY = 500;
const race = {
  id: 'race', giver: 'chop',
  brief: () => [['chop', pick(['Race tonight. Five hundred to get in. Winner takes the pot. Bring something fast.', 'Three guys think they\'re faster than you. Prove them wrong. Entry\'s five hundred.'])]],
  start(M) {
    // start at a corner near you, then a random walk over the streets (two blocks at a time) for the checkpoints.
    // Every stretch has to exist, and there has to be road behind the start line for the grid of cars
    const [px, pz] = lis(), D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const starts = [];
    for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) { const d = dist2(roadX(i), roadZ(j), px, pz); if (d > 900 && isCorner(i, j)) starts.push([d, i, j]); }
    starts.sort((a, b) => a[0] - b[0]);
    const two = (i, j, d) => hasRoad(i, j, d) && hasRoad(i + D[d][0], j + D[d][1], d);
    let best = null;
    for (const [, si, sj] of starts) {
      for (let tries = 0; tries < 12; tries++) {
        const seen = new Set([si + ',' + sj]), cps = []; let ci = si, cj = sj, last = -1;
        while (cps.length < 6) {
          const opts = [0, 1, 2, 3].filter(d => d !== (last + 2) % 4 && two(ci, cj, d) && (last >= 0 || hasRoad(ci, cj, (d + 2) % 4)) && !seen.has((ci + D[d][0] * 2) + ',' + (cj + D[d][1] * 2)));
          if (!opts.length) break;
          const d = pick(opts); ci += D[d][0] * 2; cj += D[d][1] * 2; last = d; seen.add(ci + ',' + cj); cps.push([roadX(ci), roadZ(cj)]);
        }
        if (!best || cps.length > best.cps.length) best = { s: [roadX(si), roadZ(sj)], cps };
        if (cps.length === 6) break;
      }
      if (best && best.cps.length === 6) break;
    }
    M.start = best.s; M.cps = best.cps;
    M.mark = addMark(M.start[0], M.start[1]); M.stage = 0; M.pot = payOf(6000); M.second = payOf(1000);
  },
  update(M, dt) {
    const pl = G.player, c = pl.car;
    if (M.stage === 0) {
      obj(M, c ? 'GET TO THE START LINE' : 'GET A CAR AND GET TO THE START LINE');
      if (c && near(M.start[0], M.start[1], 10)) {
        if (!pay(RACE_ENTRY)) { obj(M, 'YOU NEED ' + fmt$(RACE_ENTRY) + ' FOR THE ENTRY'); return; }
        toast('ENTRY PAID -' + fmt$(RACE_ENTRY), '#ffd23a');
        // line up the racers behind the line, facing the first checkpoint
        const a = Math.atan2(M.cps[0][0] - M.start[0], M.cps[0][1] - M.start[1]), fx = Math.sin(a), fz = Math.cos(a);
        M.racers = [];
        const cols = ['#e8c030', '#1a6ae8', '#2a8a3a'];
        [[-3.2, -8], [3.2, -8], [0, -15]].forEach(([s2, b2], i) => {
          const x = M.start[0] + fx * b2 + fz * s2, z = M.start[1] + fz * b2 - fx * s2;
          const r = own(M, addCar(i === 2 ? 'sedan' : 'muscle', x, z, a, { ai: 'script', mission: true, noDespawn: true, color: cols[i], driverLook: randomLook() }));
          r.driver = 'npc'; r.m.head.visible = true; r.script = goScript; r.goal = null; r.cp = 0; r.done = 0;
          M.racers.push(r);
        });
        c.x = M.start[0] + fz * 0; c.z = M.start[1]; c.a = a; c.v = 0;
        M.stage = 1; M.count = 3.5; M.cp = 0; M.place = 0; M.finished = 0; dropMark(M.mark); M.mark = addMark(M.cps[0][0], M.cps[0][1]);
      }
      return;
    }
    if (M.stage === 1) {
      M.count -= dt; c && (c.v = 0);
      const n = Math.ceil(M.count - 0.5);
      if (n !== M.lastN) { M.lastN = n; if (n > 0) { toast(String(n), '#ffffff'); Snd.sfx('click'); } }
      obj(M, 'GET READY · ' + Math.max(1, n));
      if (M.count <= 0.5) { M.stage = 2; toast('GO!', '#7dff8a'); Snd.sfx('star'); for (const r of M.racers) r.goal = M.cps[0]; }
      return;
    }
    if (M.stage !== 2) return;
    if (c && (c.dead || c.burning > 0)) { MX.fail(M, 'YOU WRECKED. RACE OVER'); return; }
    // you
    const [px, pz] = lis();
    if (M.cp < M.cps.length && dist2(px, pz, M.cps[M.cp][0], M.cps[M.cp][1]) < 144) {
      M.cp++; Snd.sfx('cash', 0.5); dropMark(M.mark);
      if (M.cp >= M.cps.length) {
        const place = M.finished + 1;
        if (place === 1) MX.complete(M, { cash: M.pot, rows: [['PLACE', '1ST'], ['POT', fmt$(M.pot)]], lines: [['chop', 'Look at you. Pot\'s yours.']] });
        else if (place === 2) MX.complete(M, { cash: M.second, partial: '2ND PLACE: NO POT', rows: [['PLACE', '2ND']], lines: [['chop', 'Second. Not bad. Not first.']] });
        else MX.fail(M, 'YOU CAME IN ' + (place === 3 ? '3RD' : '4TH') + '. THE ENTRY\'S GONE');
        return;
      }
      M.mark = addMark(M.cps[M.cp][0], M.cps[M.cp][1]);
    }
    // the racers (they ease off a bit when way ahead and push when behind)
    const prog = (i, x, z) => i * 1000 - (i < M.cps.length ? dist(x, z, M.cps[i][0], M.cps[i][1]) : 0);
    const me = prog(M.cp, px, pz);
    for (const r of M.racers) {
      if (r.done || r.dead) continue;
      if (dist2(r.x, r.z, r.goal[0], r.goal[1]) < 196) { r.cp++; if (r.cp >= M.cps.length) { r.done = ++M.finished; r.goal = null; r.v *= 0.5; continue; } r.goal = M.cps[r.cp]; }
      const lead = prog(r.cp, r.x, r.z) - me;
      r.goalK = lead > 600 ? 0.78 : lead > 200 ? 0.9 : lead < -400 ? 1.08 : 0.98;
    }
    if (M.finished >= M.racers.length) { MX.fail(M, 'YOU CAME IN LAST. THE ENTRY\'S GONE'); return; }
    const pos = 1 + M.finished + M.racers.filter(r => !r.done && !r.dead && prog(r.cp, r.x, r.z) > me).length;
    obj(M, 'RACE · CHECKPOINT ' + (M.cp + 1) + '/' + M.cps.length + ' · POSITION ' + pos + '/4' + (c ? '' : ' · GET IN A CAR!'));
  },
};

// ---------------------------------------------------------------- STASH HOUSE (mid)
// A rival crew's stash in the old warehouse in Hunter Park. 3 guards on a route inside (4 from Lv 14). Bottles pull them
// off their route; silenced shots don't set off the whole room. Grab the stash (5s) and get out. No guard ever saw you:
// +30% clean bonus. Product on top of the cash.
const stash = {
  id: 'stash', giver: 'boss',
  brief: () => [['boss', pick(['That crew keeps their money in the old warehouse. Guards walk the floor. Go quiet if you can.', 'Their stash house. Cash and product on a table, guards walking circles around it. Take it all.'])]],
  start(M) {
    M.W = CITY.places.warehouse; M.mark = addMark(M.W.x, M.W.z); M.stage = 0;
    M.pay = payOf(5000); M.n = G.save.level >= 14 ? 4 : 3;
    obj(M, 'GET INTO THE STASH HOUSE (THE OLD WAREHOUSE, ' + HOOD_NAME[hoodAt(M.W.x, M.W.z)] + ')');
  },
  actions(M) {
    if (M.stage < 2 && !G.inside && !G.player.car && near(M.W.x, M.W.z, 3)) return [{ label: 'SNEAK IN', pri: 6, fn: () => enterStash(M) }];
    return [];
  },
  update(M, dt) {
    if (G.inside && G.inside.kind === 'stash') {
      if (!M.seen && G.peds.some(p => p.room && p.kind === 'guard' && p.hostile)) { M.seen = true; toast('THEY KNOW YOU\'RE HERE', '#ff6a6a'); }
      return;
    }
    if (M.stage === 2) { obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.seen ? M.pay : Math.round(M.pay * 1.3 / 10) * 10, { product: { weed: 8, pills: 5 }, rows: M.seen ? [] : [['CLEAN JOB BONUS', '+30%']], lines: [['boss', M.seen ? 'Loud. But you got it.' : 'In and out and nobody saw a thing. That\'s a professional.']] }); }
  },
};
function enterStash(M) {
  const rm = ROOMS.stash; M.stage = Math.max(M.stage, 1);
  obj(M, 'GRAB THE STASH OFF THE TABLE. THE GUARDS WALK A ROUTE');
  dropMark(M.inMark); M.inMark = M.stage === 1 ? addMark(rm.ox + rm.stock[0], rm.oz + rm.stock[1]) : null;
  enterRoom('stash', M.W, { closed: true, dim: true, guards: M.n, stock: M.stage === 1 ? { label: 'GRAB THE STASH', hold: 'BAGGING IT UP', dur: 5, done: () => { M.stage = 2; dropMark(M.inMark); M.inMark = null; dropMark(M.mark); M.mark = null; Snd.sfx('cash'); toast('GOT THE STASH. GET OUT', '#7dff8a'); obj(M, 'GET OUT OF THE STASH HOUSE'); } } : null, onExit: () => { dropMark(M.inMark); M.inMark = null; } });
}

// ---------------------------------------------------------------- PROTECTION RACKET (mid)
// Three businesses you don't own. Walk in, lean on the owner at the counter (the lean meter). Land it: he pays the first
// week. Miss: he says no, so you wreck his place until he gives in, and then he pays double. Done with all 3: lose any heat.
const racket = {
  id: 'racket', giver: 'boss',
  brief: () => [['boss', pick(['Three businesses on my list. Starting today, they pay me. Explain it to them.', 'Protection. They pay, nothing happens to their shop. They don\'t pay, something happens to their shop.'])]],
  start(M) {
    M.list = bizTargets().sort(() => Math.random() - 0.5).slice(0, 3).map(id => ({ id, P: CITY.places[id], done: false, state: 'new', smash: null, mark: null }));
    for (const B of M.list) { B.mark = addMark(B.P.x, B.P.z); B.wk = weekOf(B.id); }
    M.total = 0;
  },
  actions(M) {
    const pl = G.player, I = G.inside;
    if (!I) { for (const B of M.list) if (!B.done && !pl.car && near(B.P.x, B.P.z, 2.6)) return [{ label: 'GO INSIDE (' + bizName(B.id) + ')', pri: 6, fn: () => enterRoom(B.id, B.P, { guards: bizDef(B.id).guards || 0, smashOK: () => B.state === 'wreck', onSmash: w => racketSmash(M, B, w), onExit: () => racketExit(M, B) }) }]; return []; }
    const B = M.list.find(b => b.id === I.kind && !b.done); if (!B) return [];
    if (G.hud.meter) return [];
    if (B.state === 'wreck') return [];
    const c = I.clerk, rm = I.rm, rx = rm.ox + rm.register[0], rz = rm.oz + rm.register[1] + 0.9;
    if (c && !c.dead && dist2(pl.x, pl.z, rx, rz) < 7) return [{ label: 'LEAN ON THE OWNER', pri: 6, fn: () => {
      G.actionLock = true; c.a = Math.atan2(pl.x - c.x, pl.z - c.z);
      G.hud.meter = { kind: 'racket', wait: 0.3, B, pos: 0, dir: 1, speed: 1.1, zone: newZone(0.22), hits: 0, need: 3, label: 'LEAN ON HIM: PRESS ACTION IN THE RED', col: '#ff3a3a' };
      MX.say([['player', pick(['Nice place. Be a shame if something happened to it.', NAMES.boss + ' looks after this street now. That costs money.'])]]);
    } }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'racket') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        const B = m.B;
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('punch'); m.zone = newZone(0.2); m.speed += 0.25; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; B.done = true; M.total += B.wk; Snd.sfx('cash'); toast(bizName(B.id) + ' IS PAYING +' + fmt$(B.wk), '#7dff8a'); MX.say([['debtor', pick(['Fine. FINE. Here. Same time next week.', 'Okay, okay. Nobody needs to get hurt.'])]]); } }
        else { G.hud.meter = null; G.actionLock = false; B.state = 'wreck'; B.dmg = 0; B.goal = damageGoal(G.inside.rm, 0.35, 700); MX.say([['debtor', pick(['I don\'t pay punks. Get out of my store.', 'Protection? From who, you? Get lost.'])]]); toast('WRECK HIS PLACE UNTIL HE PAYS. HIT THINGS, SHOOT THINGS', '#ff6a6a'); G.inside.panic = true; }
      }
      if (G.hud.meter && !G.inside) { G.hud.meter = null; G.actionLock = false; }
    }
    if (G.inside) { const B = M.list.find(b => b.id === G.inside.kind && !b.done); if (B && B.state !== 'wreck' && G.inside.clerk && G.inside.clerk.dead) { B.done = true; B.dead = true; toast('THE OWNER\'S DEAD. NOBODY\'S PAYING HERE', '#ff6a6a'); } }
    { const B = G.inside && M.list.find(b => b.id === G.inside.kind && !b.done && b.state === 'wreck'); if (B) { dmgBar(B.dmg, B.goal); obj(M, 'WRECK ' + theName(bizName(B.id)) + ' UNTIL HE PAYS'); return; } }
    const left = M.list.filter(b => !b.done);
    for (const B of M.list) if (B.done && B.mark) { dropMark(B.mark); B.mark = null; }
    if (left.length) { obj(M, 'SHAKE DOWN ' + left.length + ' MORE: ' + left.map(b => bizName(b.id)).join(', ')); return; }
    if (G.inside) { obj(M, 'DONE HERE. GET OUT'); return; }
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    const paying = M.list.filter(b => !b.dead).length;
    const need = M.list.length;   // up to 3: fewer if you own the rest
    if (!paying) { MX.fail(M, 'NOBODY\'S PAYING. THE OWNERS ARE DEAD'); return; }
    getAway(M, M.total, { partial: paying < need ? paying + ' OF ' + need + ' BUSINESSES PAYING' : null, rows: M.list.map(b => [bizName(b.id), b.dead ? 'OWNER DEAD' : 'PAYING']), lines: [['boss', paying < need ? 'Dead men don\'t pay. Next time, lean, don\'t shoot.' : 'New friends. That\'s how a neighborhood should work.']] });
  },
  cleanup() { G.hud.meter = null; G.actionLock = false; },
};
function racketExit(M, B) { if (B.state === 'wreck') B.state = 'new'; }
function racketSmash(M, B, worth) {
  if (B.state !== 'wreck' || B.done) return;
  B.dmg += worth; if (B.dmg < B.goal) return;
  B.state = 'paid2'; const amt = B.wk * 2; M.total += amt; B.done = true; MX.say([['debtor', 'OKAY! OKAY! I\'ll pay! Double! Just stop!']]); toast('HE PAID DOUBLE +' + fmt$(amt), '#7dff8a');
}

// ---------------------------------------------------------------- INSURANCE JOB (mid)
// The owner of a business you don't own wants it trashed for the insurance. It's after hours: walk in, 60 seconds to do
// enough damage (in dollars) before the alarm company calls it in, then get out and lose the heat (2 stars, 3 if you ran out of time: -30%).
const insurance = {
  id: 'insurance', giver: 'fixer',
  brief: () => [['fixer', pick(['Guy owns a place, business is bad, insurance is good. He left the back door open. Make it look like vandals.', 'Owner wants his own shop trashed. He gets a check, you get a cut. Sixty seconds, then the alarm company calls.'])]],
  start(M) {
    const id = M.bid = pick(bizTargets()); M.P = CITY.places[id];
    M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.pay = payOf(6000); M.late = false;
  },
  actions(M) {
    const pl = G.player;
    if (!G.inside) { if (M.stage < 2 && !pl.car && near(M.P.x, M.P.z, 2.6)) return [{ label: 'GO IN THE BACK DOOR', pri: 6, fn: () => enterInsurance(M) }]; return []; }
    return [];
  },
  update(M, dt) {
    if (M.stage === 0) { obj(M, 'GET TO ' + theName(bizName(M.bid)) + '. IT\'S AFTER HOURS'); return; }
    if (M.stage === 1 && G.inside) {
      M.clock -= dt;
      if (M.clock <= 0 && !M.late) { M.late = true; buildingAlarm(); setHeat(Math.max(G.heat, 3)); toast('THE ALARM COMPANY CALLED IT IN', '#ff6a6a'); }
      obj(M, 'WRECK THE PLACE: HIT THINGS, SHOOT THINGS' + (M.late ? ' · ALARM\'S GOING' : ' · ' + Math.ceil(M.clock) + 'S')); dmgBar(M.dmg, M.goal);
      return;
    }
    if (M.stage === 2 && G.inside) { obj(M, 'GET OUT'); return; }
    if (M.stage === 2) {
      if (!M.out) { M.out = true; setHeat(Math.max(G.heat, M.late ? 3 : 2)); if (!M.late) toast('THE ALARM COMPANY CALLED IT IN', '#ff6a6a'); }
      obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
      const amt = M.late ? Math.round(M.pay * 0.7 / 10) * 10 : M.pay;
      getAway(M, amt, { partial: M.late ? 'TOO SLOW: THE ALARM BEAT YOU (-30%)' : null, rows: [['DAMAGE', fmt$(M.dmg)]].concat(M.late ? [['TOO SLOW', '-30%']] : []), lines: [['fixer', M.late ? 'Cops got there before the adjuster. Messy. Here.' : 'Owner says it looks terrible. That\'s a compliment.']] });
    }
  },
};
function enterInsurance(M) {
  const rm = ROOMS[M.bid];
  if (M.stage === 0) { M.stage = 1; M.clock = 60; M.dmg = 0; M.goal = damageGoal(rm, 0.8, 1250); dropMark(M.mark); M.mark = null; }
  enterRoom(M.bid, M.P, { closed: true, dim: true, guards: 0, smashOK: true, onSmash: w => {
    if (M.stage !== 1) return; M.dmg += w;
    if (M.dmg >= M.goal) { M.stage = 2; G.hud.progress = null; Snd.sfx('star'); toast('THAT LOOKS LIKE VANDALS. GET OUT', '#7dff8a'); }
  } });
}

// ---------------------------------------------------------------- PRISON VAN (mid)
// A transport van drives the city. Wreck it down to 60% and it stops: 3 stars, two guards jump out shooting.
// Open the back (3s), and the prisoner runs to you. Pick him up in a car and lose 4 stars.
const PRISONER = () => ({ gender: 'm', skin: pick(['#f1c9a5', '#c68a5e', '#7a4a2a', '#e0ac82']), hair: 'buzz', hairCol: '#1a1410', shirt: '#ff7a1a', pants: '#ff7a1a' });
const prison = {
  id: 'prison', giver: 'boss',
  brief: () => [['boss', pick(['They\'re moving one of mine to county today. He doesn\'t get there.', 'Prison van, two guards, one of my guys in the back. Get him out.'])]],
  start(M) {
    const sp = roadSpotNear(G.player.x, G.player.z, 100, 200) || [CITY.parking[0].x, CITY.parking[0].z, 0];
    const v = M.van = own(M, addCar('van', sp[0], sp[1], sp[2], { ai: 'traffic', mission: true, noDespawn: true, color: '#26304a', driverLook: COP_LOOK() }));
    v.hp = v.hpMax = 300; v.soft = true; v.noEnter = true; driveTraffic(v);
    M.mark = addMark(v.x, v.z); M.stage = 0; M.pay = payOf(8000);
  },
  actions(M) {
    const v = M.van, pl = G.player;
    if (M.stage === 1 && !pl.car && v && near(v.x - Math.sin(v.a) * 3, v.z - Math.cos(v.a) * 3, 2.2)) return [{ label: 'OPEN THE BACK', pri: 6, fn: () => hold('BREAKING THE LOCK', pry(3), v.x - Math.sin(v.a) * 3, v.z - Math.cos(v.a) * 3, 2.6, () => {
      M.stage = 2; Snd.sfx('door'); setHeat(Math.max(G.heat, 4));
      const p = M.pr = own(M, addPerson('npc', v.x - Math.sin(v.a) * 3.6, v.z - Math.cos(v.a) * 3.6, PRISONER(), { state: 'stand', mission: true, noDespawn: true }));
      p.noFlee = true; p.homeSpd = 5; p.home = [pl.x, pl.z];
      MX.say([['debtor', pick(['About time! Let\'s GO!', 'I knew he\'d send somebody!'])]]);
    }) }];
    return [];
  },
  update(M, dt) {
    const v = M.van, pl = G.player;
    if (M.stage === 0) {
      if (v.dead || v.burning > 0) { MX.fail(M, 'THE VAN BLEW UP WITH HIM IN IT'); return; }
      moveMark(M.mark, v.x, v.z);
      obj(M, 'STOP THE PRISON VAN (WRECK IT DOWN TO 60%)');
      if (v.hp < v.hpMax * 0.6) {
        M.stage = 1; v.driver = null; v.ai = 'parked'; v.m.head.visible = false; v.v *= 0.3;
        setHeat(Math.max(G.heat, 3)); toast('THE VAN\'S DOWN. GUARDS ARE OUT', '#ff6a6a');
        const [rx, rz] = [Math.cos(v.a), -Math.sin(v.a)];
        for (let i = 0; i < 2; i++) { const g = own(M, addPerson('cop', v.x + rx * (i ? 2 : -2), v.z + rz * (i ? 2 : -2), COP_LOOK(), { mission: true, noDespawn: true, weapon: 'pistol', state: 'chase' })); g.aggro = true; }
      }
      return;
    }
    if (M.stage === 1) { moveMark(M.mark, v.x - Math.sin(v.a) * 3, v.z - Math.cos(v.a) * 3); obj(M, 'OPEN THE BACK OF THE VAN'); return; }
    const p = M.pr;
    if (p.dead) { MX.fail(M, 'HE DIDN\'T MAKE IT'); return; }
    if (M.stage === 2) {
      moveMark(M.mark, p.x, p.z);
      const c = pl.car;
      p.home = c ? [c.x, c.z] : [pl.x, pl.z];
      const by = dist2(c ? c.x : pl.x, c ? c.z : pl.z, p.x, p.z) < 49;
      obj(M, c ? 'PULL UP NEXT TO YOUR GUY (ORANGE JUMPSUIT) AND LET HIM IN' : by ? 'HE\'S WITH YOU. GET A CAR AND LOSE THE COPS' : 'GO BACK FOR YOUR GUY (ORANGE JUMPSUIT)');
      if (c && !c.dead && by && Math.abs(c.v) < 6) { M.stage = 3; M.car = c; c.noDespawn = true; p.car = c; p.m.root.visible = false; dropMark(M.mark); M.mark = null; Snd.sfx('door'); toast('HE\'S IN. LOSE THE COPS', '#7dff8a'); return; }
      if (!c && by) getAway(M, M.pay, { lines: [['boss', 'He\'s home. You did a good thing today. Illegal. But good.']] });   // lost them on foot, with him next to you
      return;
    }
    if (M.car.dead || M.car.burning > 0) { MX.fail(M, 'THE CAR WENT UP WITH HIM IN IT'); return; }
    if (pl.car !== M.car) {   // you got out: so does he, and he sticks with you. Any car works, he gets in the next one
      const k = M.car, r = pushOut(k.x + Math.cos(k.a) * 1.9, k.z - Math.sin(k.a) * 1.9, 0.35);
      p.car = null; p.x = r.x; p.z = r.z; p.m.root.visible = true; k.noDespawn = false; M.stage = 2; M.mark = addMark(p.x, p.z); return;
    }
    obj(M, 'LOSE THE HEAT. HE\'S WITH YOU');
    getAway(M, M.pay, { lines: [['boss', 'He\'s home. You did a good thing today. Illegal. But good.']] });
  },
};

// ================================================================ batch 3: big street jobs (Dec 29 2026)
const curbOf = (P, side, out = 4) => { const a = P.a || 0; return { x: P.x + Math.sin(a) * out + Math.cos(a) * side, z: P.z + Math.cos(a) * out - Math.sin(a) * side, a: a + Math.PI / 2 }; };
export function roomPed(kind, x, z, look, opt) { const p = addPerson(kind, x, z, look, Object.assign({ noDespawn: true }, opt || {})); p.room = true; return p; }

// ---------------------------------------------------------------- THE HIT (big)
// A target outside a club or bar with 3 bodyguards (4 from Lv 22) and his car at the curb. Once they spot you, he runs for
// the car and drives off; wreck it below 50% and he bails on foot. Take him out, lose the heat. Silenced with no stars = +50%.
const VIP_LOOK = () => Object.assign(randomLook(), { top: 'leather', neck: 'chain', face: 'shades', hat: null, gender: 'm' });
const hit = {
  id: 'hit', giver: 'boss',
  brief: () => [['boss', pick(['There\'s a man who thinks he can cut me out. He can\'t. He\'ll be outside his club tonight.', 'A contract. Name, place, done. His guys are good, so be better.'])]],
  start(M) {
    const ok = ['nightclub', 'diner', 'bar', 'golf', 'pawn'].map(n => CITY.places[n]).filter(P => P && !near(P.x, P.z, 70));
    const P = pick(ok.length ? ok : [CITY.places.bar]), a = P.a || 0;
    const x = P.x + Math.sin(a) * 2.2 + Math.cos(a) * 3, z = P.z + Math.cos(a) * 2.2 - Math.sin(a) * 3;
    const t = M.tgt = own(M, addPerson('npc', x, z, VIP_LOOK(), { state: 'stand', home: [x, z], mission: true, noDespawn: true, cash: irand(300, 900) }));
    t.noFlee = true; t.hp = t.hpMax = 60; t.homeSpd = 5;
    t.onDeath = (p, by) => { M.clean = by === G.player && G.player.quietT > 0 && heatLevel() === 0; };
    sentries(M, M, G.save.level >= 22 ? 4 : 3, x, z, SECURITY_LOOK, () => { M.spotted = true; });
    const c = curbOf(P, -5);
    M.car = own(M, addCar('muscle', c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true, color: '#101010', driverLook: VIP_LOOK() }));
    M.car.noEnter = true; M.car.soft = true;
    M.mark = addMark(x, z, 0xff3a3a); M.stage = 0; M.pay = payOf(12000);
  },
  update(M, dt) {
    const t = M.tgt, c = M.car, pl = G.player;
    if (t.dead) {
      if (M.stage !== 3) { M.stage = 3; dropMark(M.mark); M.mark = null; toast(M.clean ? 'CLEAN HIT' : 'TARGET DOWN', '#7dff8a'); }
      obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
      getAway(M, M.clean ? Math.round(M.pay * 1.5 / 10) * 10 : M.pay, { rows: M.clean ? [['CLEAN HIT BONUS', '+50%']] : [], lines: [['boss', M.clean ? 'Nobody heard a thing. That\'s art.' : 'It\'s done. Loud, but done.']] });
      return;
    }
    // he panics: bodyguards spotted you, he got hit, or there was shooting
    if (M.stage === 0 && (M.spotted || t.hp < t.hpMax || heatLevel() >= 1 || (M.crew || []).some(g => g.aggro || g.dead))) { M.stage = 1; toast('HE\'S RUNNING FOR HIS CAR', '#ff6a6a'); MX.say([['debtor', pick(['GET ME OUT OF HERE!', 'Who sent you?! WHO?!'])]]); }
    if (M.stage === 1 && !t.car) {
      if (!c.dead && c.burning <= 0) { t.home = [c.x, c.z]; if (dist2(t.x, t.z, c.x, c.z) < 7) { M.stage = 2; t.car = c; t.m.root.visible = false; c.driver = 'npc'; c.m.head.visible = true; driveTraffic(c); c.flee = 999; toast('HE\'S DRIVING OFF', '#ff6a6a'); } }
      else { t.home = null; t.state = 'flee'; t.flee = 20; t.fx = pl.x; t.fz = pl.z; t.noFlee = false; }
    }
    if (M.stage === 2) {
      if (c.dead || c.burning > 0 || c.hp < c.hpMax * 0.5) { t.car = null; t.m.root.visible = true; t.x = c.x + Math.cos(c.a) * 2.2; t.z = c.z - Math.sin(c.a) * 2.2; t.home = null; t.noFlee = false; t.state = 'flee'; t.flee = 30; t.fx = pl.x; t.fz = pl.z; c.driver = null; c.ai = 'parked'; c.v = 0; c.flee = 0; c.m.head.visible = false; M.stage = 1; toast('HE BAILED ON FOOT', '#ffd23a'); }
      else if (!near(c.x, c.z, 260)) { MX.fail(M, 'HE GOT AWAY'); return; }
    }
    if (M.stage === 1 && t.state === 'flee') { t.fx = pl.car ? pl.car.x : pl.x; t.fz = pl.car ? pl.car.z : pl.z; t.flee = Math.max(t.flee, 3); }
    const [mx, mz] = t.car ? [c.x, c.z] : [t.x, t.z]; moveMark(M.mark, mx, mz);
    obj(M, M.stage === 0 ? 'TAKE OUT THE TARGET (SHADES, CHAIN). 3 BODYGUARDS. SILENCED + NO STARS PAYS +50%' : t.car ? 'HE\'S IN HIS CAR. WRECK IT OR TAKE HIM OUT' : 'TAKE HIM OUT BEFORE HE GETS AWAY');
  },
};

// ---------------------------------------------------------------- CONTAINER HEIST (big)
// A Hunter Park container yard, 6 numbered containers and 3 yard guards. The manifest gives the number. Cut the right lock (6s),
// bring the box truck to it, load it (5s): 2 stars. Deliver the truck to the old warehouse with no heat. Pay x condition.
const container = {
  id: 'container', giver: 'fixer',
  brief: () => [['fixer', pick(['There\'s a container in Hunter Park with a lot of somebody else\'s money in it. I\'ve got the number off the manifest.', 'One box in that yard is worth more than the whole yard. Cut it, load it, drive it.'])]],
  start(M) {
    const Y = M.Y = CITY.yards.slice().sort((a, b) => dist2(b.L.x0, b.L.z0, G.player.x, G.player.z) - dist2(a.L.x0, a.L.z0, G.player.x, G.player.z))[0];
    const stacks = Y.stacks.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(6, Y.stacks.length));
    const used = new Set();
    M.boxes = stacks.map(sp => { let n; do n = irand(1000, 9999); while (used.has(n)); used.add(n); return { x: sp.x, z: sp.z1 + 0.9, num: n }; });
    M.right = pick(M.boxes);
    G.jobTags = M.boxes.map(b => ({ x: b.x, z: b.z - 0.8, y: 2.2, label: '#' + b.num, col: '#ffd23a', r: 22 }));
    M.cx = (Y.L.x0 + Y.L.x1) / 2; M.cz = (Y.L.z0 + Y.L.z1) / 2;
    sentries(M, M, 3, M.cx, M.cz, SECURITY_LOOK, () => { if (!M.loud) { M.loud = true; toast('YARD GUARDS!', '#ff6a6a'); } });
    M.mark = addMark(M.cx, M.cz); M.stage = 0; M.pay = payOf(14000); M.W = CITY.places.warehouse; M.usesChop = true;
  },
  actions(M) {
    const pl = G.player; if (pl.car) {
      if (M.stage === 3 && pl.car === M.truck && dist2(M.truck.x, M.truck.z, M.W.x, M.W.z) < 100) {
        if (heatLevel() >= 1) return [{ label: NAMES.fixer + ': "NOT WITH COPS ON YOU."', pri: 6, fn: () => Snd.sfx('deny') }];
        return [{ label: 'DELIVER THE CONTAINER', pri: 6, fn: () => { const t = M.truck, k = t.hp / t.hpMax, amt = Math.round(M.pay * Math.min(1, k + 0.2) / 10) * 10; exitCar(true); removeCar(t); M.truck = null; MX.complete(M, { cash: amt, rows: [['TRUCK CONDITION', Math.round(k * 100) + '%']], lines: [['fixer', 'I don\'t even want to know how you got that out of there. Here.']] }); } }];
      }
      return [];
    }
    if (M.stage === 0) for (const b of M.boxes) if (!b.checked && dist2(pl.x, pl.z, b.x, b.z) < 6.25) {
      if (b !== M.right) return [{ label: 'CHECK #' + b.num, pri: 6, fn: () => { b.checked = true; toast('#' + b.num + ': NOT ON THE MANIFEST', '#bbbbbb'); } }];
      return [{ label: 'CUT THE LOCK ON #' + b.num, pri: 6, fn: () => hold('CUTTING THE LOCK', pry(6), b.x, b.z, 2.8, () => {
        M.stage = 1; Snd.sfx('pinfail'); toast('IT\'S THE ONE. GO GET THE TRUCK', '#7dff8a');
        const sp = roadSpotNear(M.cx, M.cz, 18, 60) || [M.cx + 30, M.cz, 0];
        M.truck = own(M, addCar('van', sp[0], sp[1], sp[2], { ai: 'parked', mission: true, noDespawn: true, color: '#e8e8e8' })); M.truck.hp = M.truck.hpMax = 260;
        dropMark(M.mark); M.mark = addMark(sp[0], sp[1]);
      }) }];
    }
    if (M.stage === 2 && dist2(pl.x, pl.z, M.right.x, M.right.z) < 9 && M.truck && dist2(M.truck.x, M.truck.z, M.right.x, M.right.z) < 900)
      return [{ label: 'LOAD THE TRUCK', pri: 6, fn: () => hold('LOADING THE CRATES', 5, M.right.x, M.right.z, 3.2, () => { M.stage = 3; setHeat(Math.max(G.heat, 2)); toast('THE YARD CALLED IT IN', '#ff6a6a'); dropMark(M.mark); M.mark = addMark(M.W.x, M.W.z); }) }];
    return [];
  },
  update(M, dt) {
    const t = M.truck;
    if (t && (t.dead || t.burning > 0)) { MX.fail(M, 'THE TRUCK\'S GONE. SO IS THE MONEY'); return; }
    if (t && G.player.car === t) G.hud.carHp = t.hp / t.hpMax; else G.hud.carHp = null;
    if (M.stage === 0) { obj(M, 'FIND CONTAINER #' + M.right.num + ' IN THE YARD (' + HOOD_NAME[hoodAt(M.cx, M.cz)] + ')'); return; }
    if (M.stage === 1) {
      obj(M, G.player.car === t ? 'BACK THE TRUCK UP TO #' + M.right.num : 'GET THE BOX TRUCK');
      if (G.player.car === t && dist2(t.x, t.z, M.right.x, M.right.z) < 900) { M.stage = 2; dropMark(M.mark); M.mark = addMark(M.right.x, M.right.z); toast('GET OUT AND LOAD IT', '#ffd23a'); }
      return;
    }
    if (M.stage === 2) { obj(M, 'LOAD THE TRUCK (ON FOOT, AT THE CONTAINER)'); return; }
    obj(M, G.player.car === t ? (heatLevel() ? 'LOSE THE COPS, THEN ' : '') + 'BRING IT TO THE OLD WAREHOUSE' : 'GET BACK IN THE TRUCK');
    if (G.player.car !== t) moveMark(M.mark, t.x, t.z); else if (M.mark.x !== M.W.x) moveMark(M.mark, M.W.x, M.W.z);
  },
  cleanup() { G.jobTags = []; G.hud.carHp = null; },
};

// ---------------------------------------------------------------- JEWELRY STORE (big)
// Downtown jewelry store, open, a clerk, customers and a guard (2 from Lv 25). Smash the 8 glass cases (1s each): the
// first one sets off the alarm (3 stars) and the cops come in after a while. Leave with whatever you've got, lose the heat.
function caseOpen(M, p) {
  M.n++; M.got += M.case$; toast('+' + fmt$(M.case$) + ' IN JEWELRY', '#7dff8a'); Snd.sfx('cash', 0.6);
  if (!M.alarm) { M.alarm = true; buildingAlarm(); setHeat(Math.max(G.heat, 3)); G.inside.panic = true; aggroGuards(); toast('ALARM! THE COPS ARE ON THE WAY', '#ff6a6a'); }
}
const jewelry = {
  id: 'jewelry', giver: 'fixer',
  brief: () => [['fixer', pick(['Jewelry store downtown. Glass cases, one guard, an alarm you can\'t beat. So be fast.', 'Smash and grab. Every case you open is money. Every second you stay, the cops get closer.'])]],
  start(M) { M.P = CITY.places.jewelry; M.mark = addMark(M.P.x, M.P.z); M.got = 0; M.n = 0; M.cases = null; M.case$ = payOf(2500); },
  actions(M) {
    const pl = G.player;
    if (!G.inside) { if (!pl.car && near(M.P.x, M.P.z, 2.6)) return [{ label: 'GO INSIDE', pri: 6, fn: () => { enterRoom('jewelry', M.P, { guards: G.save.level >= 25 ? 2 : 1, smashOK: true, onSmash: (w, p) => { if (p.kind === 'case' && p.dead) caseOpen(M, p); } }); } }]; return []; }
    if (G.inside.kind !== 'jewelry') return [];
    // break the glass with whatever you've got; bare hands can grab one too, slower
    for (const p of ROOMS.jewelry.props) if (p.kind === 'case' && !p.dead && dist2(pl.x, pl.z, p.cx, p.cz) < 4.4) return [{ label: 'SMASH THE CASE', pri: 6, fn: () => hold('SMASHING THE GLASS', 0.9, p.cx, p.cz, 2.4, () => hitProp(p, 999, p.cx, 1, p.cz, pl)) }];
    return [];
  },
  update(M, dt) {
    if (G.inside && G.inside.kind === 'jewelry') { obj(M, M.n ? 'CASES ' + M.n + '/8 · ' + fmt$(M.got) + ' · GET OUT WHENEVER YOU\'RE READY' : 'SMASH THE GLASS CASES'); return; }
    if (!M.n) { obj(M, 'GET TO THE JEWELRY STORE (' + HOOD_NAME[hoodAt(M.P.x, M.P.z)] + ')'); return; }
    dropMark(M.mark); M.mark = null;
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    getAway(M, M.got, { partial: M.n < 8 ? M.n + ' OF 8 CASES' : null, rows: [['CASES', M.n + '/8']], lines: [['fixer', M.n >= 6 ? 'You cleaned the place out. Beautiful.' : 'Not bad. Not everything, but not bad.']] });
  },
};

// ---------------------------------------------------------------- MANSION BURGLARY (big, night)
// A Canyon Crest estate. The alarm panel at the door (meter; miss = the alarm's tripped: 2 stars and the guards know). Inside:
// 2 guards on a route (3 from Lv 28) and a dog that barks when it sees you. Crack the wall safe (8s) and take the two
// paintings (2.5s each). Leave once the safe is done, lose the heat.
const mansion = {
  id: 'mansion', giver: 'boss', night: true,
  brief: () => [['boss', pick(['A man in Canyon Crest owes people like me. He keeps it in a wall safe. And he has a dog. Bring a bottle.', 'Big house, big safe, two paintings worth more than your car. In and out before sunrise.'])]],
  start(M) {
    waitForDark();
    M.P = CITY.places.estate; M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.got = 0;
    M.safe$ = payOf(15000); M.art$ = payOf(3000); M.art = [false, false];
  },
  actions(M) {
    const pl = G.player;
    if (G.hud.meter) return [];
    if (!G.inside) {
      if (pl.car || !near(M.P.x, M.P.z, 2.6)) return [];
      if (M.stage === 0) return [{ label: 'DISABLE THE ALARM PANEL', pri: 6, fn: () => { G.actionLock = true; G.hud.meter = { kind: 'panel', wait: 0.3, pos: 0, dir: 1, speed: 1.0, zone: newZone(0.15), hits: 0, need: 3, label: 'THE ALARM PANEL: PRESS ACTION IN THE GOLD', col: '#ffd23a' }; } }];
      return [{ label: 'GO INSIDE', pri: 6, fn: () => enterMansion(M) }];
    }
    if (G.inside.kind !== 'mansion') return [];
    const rm = ROOMS.mansion, sx = rm.ox + rm.safe[0], sz = rm.oz + rm.safe[1] + 1.1;
    if (!M.safeDone && dist2(pl.x, pl.z, sx, sz) < 4) return [{ label: 'CRACK THE SAFE', pri: 6, fn: () => hold('CRACKING THE SAFE', 8, sx, sz, 2.4, () => { M.safeDone = true; M.got += M.safe$; Snd.sfx('cash'); toast('THE SAFE +' + fmt$(M.safe$), '#7dff8a'); }) }];
    for (let i = 0; i < 2; i++) { if (M.art[i]) continue; const ax = rm.ox + rm.art[i][0], az = rm.oz + rm.art[i][1] + 1; if (dist2(pl.x, pl.z, ax, az) < 4) return [{ label: 'TAKE THE PAINTING', pri: 6, fn: () => hold('TAKING IT OFF THE WALL', 2.5, ax, az, 2.4, () => { M.art[i] = true; M.got += M.art$; Snd.sfx('cash'); toast('A PAINTING +' + fmt$(M.art$), '#7dff8a'); }) }]; }
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'panel') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.14); m.speed += 0.2; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; M.stage = 1; toast('ALARM\'S OFF', '#7dff8a'); } }
        else { G.hud.meter = null; G.actionLock = false; M.stage = 1; M.alarm = true; buildingAlarm(M.P); setHeat(Math.max(G.heat, 2)); toast('YOU TRIPPED THE ALARM', '#ff6a6a'); }
      }
      if (!near(M.P.x, M.P.z, 3.5)) { G.hud.meter = null; G.actionLock = false; }
    }
    if (G.inside && G.inside.kind === 'mansion') {
      if (!M.dog && G.inside.t > 0.1) { const rm = ROOMS.mansion; const d = M.dog = roomPed('dog', rm.ox - 4, rm.oz - 1, { dog: true }); d.home = [rm.ox - 4, rm.oz - 1]; d.hp = d.hpMax = 40; if (M.alarm) { d.hostile = true; aggroGuards(); } }
      obj(M, (M.safeDone ? 'GOT THE SAFE' : 'CRACK THE SAFE (BACK RIGHT)') + ' · PAINTINGS ' + M.art.filter(Boolean).length + '/2' + (M.safeDone ? ' · GET OUT WHEN YOU\'RE READY' : ''));
      return;
    }
    M.dog = null;
    if (!M.safeDone) { obj(M, M.stage === 0 ? 'GET TO THE ESTATE IN ' + NAMES.hills + '. DISABLE THE ALARM PANEL' : 'GO INSIDE'); return; }
    dropMark(M.mark); M.mark = null;
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    getAway(M, M.got, { paintings: M.art.filter(Boolean).length, rows: [['SAFE', fmt$(M.safe$)], ['PAINTINGS', M.art.filter(Boolean).length + '/2']], lines: [['boss', 'The paintings too? You have taste. Here.']] });
  },
  cleanup() { G.hud.meter = null; G.actionLock = false; },
};
function enterMansion(M) {
  M.dog = null;
  enterRoom('mansion', M.P, { closed: true, dim: true, guards: G.save.level >= 28 ? 3 : 2 });
  if (M.alarm) setTimeout(() => { if (G.inside && G.inside.kind === 'mansion') aggroGuards(); }, 500);
}

// ---------------------------------------------------------------- THE CARD GAME (big)
// High-stakes poker in the golf club's back room: 4 players, 2 armed bodyguards (3 from Lv 32) who go for their guns the
// moment you draw. STICK UP THE GAME, TAKE THE POT (5s), get out (3 stars), lose the heat.
const cards = {
  id: 'cards', giver: 'boss',
  brief: () => [['boss', pick(['Every Thursday, rich men lose money in the back room at Snooty Canyon. Tonight they lose it to you.', 'The pot on that table is more than most people make in a year. Their bodyguards know that too.'])]],
  start(M) { M.P = CITY.places.golf; M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.pot = payOf(18000); },
  actions(M) {
    const pl = G.player;
    if (!G.inside) { if (M.stage < 2 && !pl.car && near(M.P.x, M.P.z, 2.6)) return [{ label: 'GO TO THE BACK ROOM', pri: 6, fn: () => enterCards(M) }]; return []; }
    if (G.inside.kind !== 'cardroom' || M.stage >= 2) return [];
    const rm = ROOMS.cardroom;
    if (dist2(pl.x, pl.z, rm.ox, rm.oz) > 12) return [];
    if (M.stage === 0) return [{ label: 'STICK UP THE GAME', pri: 6, fn: () => {
      if (!isGun(pl.weapon)) { toast('PULL YOUR GUN FIRST', '#ffd23a'); Snd.sfx('deny'); return; }
      M.stage = 1; G.inside.panic = true; aggroGuards(); setHeat(Math.max(G.heat, 1)); Snd.sfx('scream', 0.6);
      for (const p of M.players || []) if (!p.dead) { p.state = 'handsup'; p.t2 = 999; }
      MX.say([['player', pick(['Nobody move. The pot\'s mine.', 'Hands on the table. All of them.'])]]);
    } }];
    return [{ label: 'TAKE THE POT', pri: 6, fn: () => hold('SWEEPING THE TABLE', 5, rm.ox, rm.oz, 3.4, () => { M.stage = 2; Snd.sfx('cash'); toast('THE POT +' + fmt$(M.pot), '#7dff8a'); }) }];
  },
  update(M, dt) {
    if (G.inside && G.inside.kind === 'cardroom') { obj(M, M.stage === 0 ? 'STICK UP THE TABLE. THE BODYGUARDS DRAW WHEN YOU DO' : M.stage === 1 ? 'TAKE THE POT' : 'GET OUT'); return; }
    if (M.stage < 2) { obj(M, 'GO TO THE BACK ROOM AT SNOOTY CANYON GOLF CLUB (' + HOOD_NAME[hoodAt(M.P.x, M.P.z)] + ')'); if (M.stage === 1) M.stage = 0; return; }
    if (!M.out) { M.out = true; setHeat(Math.max(G.heat, 3)); dropMark(M.mark); M.mark = null; }
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    getAway(M, M.pot, { lines: [['boss', 'Rich men crying over cards. My favorite sound.']] });
  },
};
function enterCards(M) {
  const rm = ROOMS.cardroom;
  enterRoom('cardroom', M.P, { closed: true, guards: G.save.level >= 32 ? 3 : 2 });
  setTimeout(() => {
    if (!G.inside || G.inside.kind !== 'cardroom') return;
    M.players = rm.seats.map(([x, z]) => { const p = roomPed('npc', rm.ox + x, rm.oz + z, VIP_LOOK(), { state: 'stand', home: [rm.ox + x, rm.oz + z], cash: irand(200, 600) }); p.a = Math.atan2(-x, -z); p.noFlee = true; return p; });
  }, 450);
}

export const JOB_DEFS = { stickup, cartheft, collections, pharmacy, deal, armored, bank, corner, getaway, package: package_, repo, snitch, hijack, race, stash, racket, insurance, prison, hit, container, jewelry, mansion, cards };
export const jobInfo = id => JOBS.find(j => j.id === id);
export function cleanupJob(M) {
  if (!M) return;
  if (M.def.cleanup) M.def.cleanup(M);
  clearMarks();
  for (const t of M.owned || []) { if (t.C) { if (G.player.car === t) continue; removeCar(t); } else removePerson(t); }
  G.hud.objective = ''; G.hud.meter = null; G.actionLock = false; G.noCops = false; G.god = false; G.hud.carHp = null; G.hud.gauge = null; G.creep = false; G.carry = false;
}
void fmt$;
