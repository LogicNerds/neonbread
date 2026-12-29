// Street jobs (open world): repeatable, picked from the phone or at home. No story, no ending.
// Store Stickup, Car Theft, Collections, Pharmacy Break-in, The Buy. Pay scales with your level.
import { R, makeMarker, setTimeOfDay } from './gfx.js';
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$, angWrap, angTo } from './state.js';
import { NAMES, NBX, NBZ, JOBS, CARS, hoodAt } from './config.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { driveTraffic, addPerson, addCar, removePerson, removeCar, setHeat, heatLevel, spawnRival, toast, laneSpot, randomLook, GANG_LOOK, dropCash, lis, crime } from './world.js';
import { pay } from './economy.js';
import { chopSpot, exitCar } from './play.js';
import { enterRoom, leaveRoom, ROOMS } from './interior.js';

// set by main.js: say(lines, done), complete(M, result), fail(M, reason)
export const MX = { say: null, complete: null, fail: null };
const lvlMul = () => 1 + 0.07 * (G.save.level - 1);   // pay grows with your level
const payOf = n => Math.round(n * lvlMul() / 10) * 10;

// ---------------------------------------------------------------- helpers
export function addMark(x, z, col) { const m = makeMarker(col); m.position.set(x, 0, z); R.scene.add(m); const k = { x, z, m }; G.markers.push(k); return k; }
export function moveMark(k, x, z) { k.x = x; k.z = z; k.m.position.set(x, 0, z); }
export function dropMark(k) { if (!k) return; R.scene.remove(k.m); const i = G.markers.indexOf(k); if (i >= 0) G.markers.splice(i, 1); }
export function clearMarks() { for (const k of G.markers) R.scene.remove(k.m); G.markers.length = 0; }
const near = (x, z, r) => { const [px, pz] = lis(); return dist2(px, pz, x, z) < r * r; };
const obj = (M, t) => { M.objective = t; G.hud.objective = t; };
function roadSpotNear(x, z, minD, maxD) {
  for (let k = 0; k < 60; k++) {
    const i = irand(0, NBX), j = irand(0, NBZ), d = irand(0, 3);
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]][d];
    if (i + DIR[0] < 0 || i + DIR[0] > NBX || j + DIR[1] < 0 || j + DIR[1] > NBZ) continue;
    const s = rand(12, 52), p = laneSpot(i, j, d, s);
    const dd = dist(p[0], p[1], x, z);
    if (dd >= minD && dd <= maxD) return [p[0], p[1], Math.atan2(DIR[0], DIR[1])];
  }
  return null;
}
function forceRival(x, z) { const sp = roadSpotNear(x, z, 30, 60); if (sp && !G.rivalOut) spawnRival(sp); }
function own(M, thing) { (M.owned = M.owned || []).push(thing); return thing; }
function newZone(w) { const a = rand(0.1, 0.9 - w); return [a, a + w]; }
function meterTick(m, dt) { m.pos += m.dir * dt * m.speed; if (m.pos > 1) { m.pos = 1; m.dir = -1; } if (m.pos < 0) { m.pos = 0; m.dir = 1; } }
// "lose the heat" finish used by several jobs
function getAway(M, pay, extra) {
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
    'My guy says the bookies drop their week at a corner store. It sits in the back-office safe till pickup. Get it.',
    'Back-office safe, corner store. Bookie money. The clerk knows the combo. Make him remember it.',
  ])], ['fixer', 'The register\'s yours if you want it. The safe, I take forty percent. My tip, my guy.']],
  start(M) {
    const open = CITY.stores.filter(st => !(st.cool > G.t));
    M.store = pick(open.length ? open : CITY.stores);
    M.mark = addMark(M.store.x, M.store.z);
    M.bag = Math.round((irand(2000, 3000) + 400 * (G.save.level - 1)) / 10) * 10;
    M.stage = 0;
    obj(M, 'GO TO THE MARKED CORNER STORE' + (M.store.b[1] < 3 ? ' (IT HAS A GUARD)' : '') + ' AND STICK UP THE CLERK');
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
      const o = ROOMS.office, toHim = angTo(pl.x, pl.z, c.x, c.z), onHim = !['fists', 'bottle'].includes(pl.weapon) && (pl.target === c || Math.min(Math.abs(angWrap(toHim - pl.a)), Math.abs(angWrap(toHim - G.camYaw))) < 0.7) && near(c.x, c.z, 5);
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
    guards: M.store.b[1] < 3 ? 1 : 0,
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
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3), gx = x + Math.sin(a) * 3.2, gz = z + Math.cos(a) * 3.2;
    const g = own(M, addPerson('gang', gx, gz, look ? look() : GANG_LOOK(), { mission: true, noDespawn: true, weapon: i === 2 ? 'smg' : 'pistol', cash: irand(40, 140) }));
    g.enemy = true; g.sentry = true; g.home = [gx, gz]; g.homeA = a; E.crew.push(g);
    if (aggroOnSpot) g.onSpot = aggroOnSpot;
  }
  for (const g of E.crew) g.group = E.crew;
}
function lockMeter(label) { G.actionLock = true; G.hud.meter = { kind: 'carlock', wait: 0.3, pos: 0, dir: 1, speed: 0.9, zone: newZone(0.17), hits: 0, need: 3, label, col: '#ffd23a' }; }
const SCEN = {
  tracker: { name: 'TRACKER', hint: 'IT HAS A TRACKER: THE COPS FOLLOW YOU ALL THE WAY', setup(M, E) { orderCar(M, E, freeSpot(inHood('down', 'flats'))); },
    onEnter(M, E) { toast('TRACKER! THE COPS CAN SEE IT. ' + NAMES.chop + ' WILL KILL IT', '#ff6a6a'); setHeat(Math.max(G.heat, 2)); },
    update(M, E) { if (G.player.car === E.car) G.heat = Math.max(G.heat, 2); }, hotOk: true },
  guarded: { name: 'GUARDED', hint: 'THE OWNER AND HIS BOYS ARE STANDING AROUND IT', setup(M, E) { const sp = freeSpot(inHood('flats', 'docks')); orderCar(M, E, sp); sentries(M, E, 3, sp.x, sp.z); } },
  driveway: { name: 'HILLS DRIVEWAY', hint: 'LOCKED, IN THE HILLS. PICK THE LOCK. PATROLS EVERYWHERE', setup(M, E) { orderCar(M, E, freeSpot(inHood('hills')), 'muscle'); E.locked = true; } },
  yard: { name: 'DOCKS YARD', hint: 'CHAINED UP IN A DOCKS YARD. CUT THE CHAIN. A YARD GUARD WALKS IT', setup(M, E) { const sp = freeSpot(inHood('docks')); orderCar(M, E, sp, 'pickup'); E.chained = true; sentries(M, E, 1, sp.x, sp.z, SECURITY); } },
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
  offduty: { name: 'OFF-DUTY COP', hint: 'A COP\'S OWN CAR, PARKED BY THE DINER. 3 STARS THE SECOND YOU TAKE IT', setup(M, E) {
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
    if (!E.taken) { E.taken = true; if (E.S.onEnter) E.S.onEnter(M, E); else { Snd.sfx('alarm'); toast('CAR ALARM!', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); } }
    dropMark(M.mark); const sp = chopSpot(); M.mark = addMark(sp.x, sp.z);
  },
  onExitCar(M, c) { const E = M.list[M.i]; if (E && c === E.car && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); } },
  actions(M) {
    const E = M.list[M.i]; if (!E || !E.car || G.hud.meter) return [];
    const c = E.car, pl = G.player, out = [];
    if (!pl.car && near(c.x, c.z, 3.2)) {
      if (E.locked) out.push({ label: 'PICK THE CAR LOCK', pri: 6, fn: () => { E.picking = true; lockMeter('PICK THE LOCK: PRESS ACTION IN THE GOLD'); } });
      else if (E.chained) out.push({ label: 'CUT THE CHAIN', pri: 6, fn: () => { pl.hold = { label: 'CUTTING THE CHAIN', t: 0, dur: 5, x: c.x, z: c.z, r: 3.4, onFoot: true, done: () => { E.chained = false; Snd.sfx('pinfail'); toast('CHAIN\'S OFF', '#7dff8a'); }, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') }; } });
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
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; E.locked = false; toast('UNLOCKED', '#7dff8a'); } }
        else { m.hits = Math.max(0, m.hits - 1); Snd.sfx('pinfail'); m.zone = newZone(0.17); toast('PIN SLIPPED', '#ff6a6a'); G.heat = Math.min(0.9, G.heat + 0.2); }
      }
      if (!near(c.x, c.z, 4)) { G.hud.meter = null; G.actionLock = false; }
    }
    // you can't drive off until it's unlocked / unchained / you have the keys
    if (G.player.car === c && (E.locked || E.chained || E.keys === false)) { exitCar(true); toast(E.chained ? 'IT\'S CHAINED UP' : E.locked ? 'IT\'S LOCKED' : 'NO KEYS', '#ff6a6a'); }
    if (E.S.update) E.S.update(M, E, dt);
    if (c.dead || c.burning > 0 || c.hp < c.hpMax * 0.4) { toast('YOU WRECKED IT. NOTHING FOR THAT ONE', '#ff6a6a'); E.failed = true; nextCar(M); return; }
    if (G.player.car !== c && (E.taken || E.S === SCEN.moving)) moveMark(M.mark, c.x, c.z);
    if (G.player.car === c) G.hud.carHp = c.hp / c.hpMax;
    const mm = Math.floor(Math.max(0, M.left) / 60), ss = String(Math.floor(Math.max(0, M.left) % 60)).padStart(2, '0');
    obj(M, 'CAR ' + (M.i + 1) + '/3 · ' + mm + ':' + ss + ' LEFT · ' + E.S.name + ': ' + (G.player.car === c ? 'DELIVER IT TO ' + NAMES.chop + (E.minHp ? ' (KEEP IT OVER 80%)' : '') : E.tag || E.S.hint));
  },
  cleanup() { G.hud.carHp = null; G.hud.meter = null; G.actionLock = false; },
};
function nextCar(M) {
  dropMark(M.mark); M.mark = null; G.hud.carHp = null;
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
  if (E.minHp && k < E.minHp) { pay = 0; toast(NAMES.chop + ': "SCRATCHED. THE BUYER WON\'T TAKE IT."', '#ff6a6a'); }
  else { M.delivered++; toast('DELIVERED +' + fmt$(pay), '#7dff8a'); Snd.sfx('cash'); }
  E.paid = pay; M.paid += pay; G.save.cash += pay;
  if (heatLevel() >= 1 && E.S.hotOk) setHeat(0);   // he kills the tracker
  nextCar(M);
}
function finishOrder(M, timedOut) {
  if (M.ended) return;
  const all = M.delivered === 3, bonus = all ? payOf(ORDER_BONUS) : 0;
  if (!M.delivered) { MX.fail(M, timedOut ? 'OUT OF TIME. THE BUYER WALKED.' : 'NOTHING DELIVERED. THE BUYER WALKED.'); return; }
  const rows = M.list.map((E, i) => ['CAR ' + (i + 1) + ': ' + E.S.name, E.paid ? fmt$(E.paid) : 'NOTHING']);
  rows.push(['FULL ORDER BONUS', all ? fmt$(bonus) : timedOut ? 'NO (OUT OF TIME)' : 'NO']);
  MX.complete(M, { cash: bonus, paid: M.paid + bonus, rows });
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
    setTimeOfDay(true);
    M.ph = CITY.places.pharmacy; M.mark = addMark(M.ph.x, M.ph.z); M.stage = 0;
    obj(M, 'PICK THE LOCK ON THE PHARMACY DOOR');
    M.pay = payOf(300); M.pills = 8 + Math.floor(G.save.level / 2);
  },
  actions(M) {
    if (G.hud.meter) return [];
    if (M.stage === 0 && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'PICK THE LOCK', pri: 5, fn: () => { G.actionLock = true; G.hud.meter = { kind: 'pick', wait: 0.3, pos: 0, dir: 1, speed: 0.9, zone: newZone(0.16), hits: 0, need: 3, label: 'PICK THE LOCK: PRESS ACTION IN THE GOLD', col: '#ffd23a' }; } }];
    if (M.stage === 1 && !G.inside && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'GO BACK INSIDE', pri: 5, fn: () => enterPharmacy(M) }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'pick') {
      meterTick(m, dt);
      if (m.wait > 0) m.wait -= dt;
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; M.stage = 1; toast('YOU\'RE IN', '#7dff8a'); enterPharmacy(M); } }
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
  cleanup() { G.hud.meter = null; G.actionLock = false; setTimeOfDay(false); },
};
function enterPharmacy(M) {
  obj(M, 'GRAB THE STOCK AT THE COUNTER. WATCH OUT FOR THE GUARD.');
  const rm = ROOMS.pharmacy; dropMark(M.inMark); M.inMark = addMark(rm.ox + rm.stock[0], rm.oz + rm.stock[1]);
  enterRoom('pharmacy', M.ph, { closed: true, dim: true, guards: 2, stock: { label: 'GRAB THE STOCK', hold: 'CLEANING OUT THE SHELVES', dur: 5, done: () => grabbed(M) }, onExit: () => { dropMark(M.inMark); M.inMark = null; } });
}
function grabbed(M) { dropMark(M.mark); dropMark(M.inMark); M.inMark = null; M.stage = 2; M.t = 0; Snd.sfx('alarm'); toast('GOT THE STOCK', '#7dff8a'); setHeat(3); obj(M, 'GET OUT. LOSE THE HEAT.'); }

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
// The truck leaves the depot in the Docks and drives the city. Wreck it enough to stop it (ram it, shoot it),
// deal with the guards, then crack the back. Don't blow it up: the cash burns.
const SECURITY_LOOK = () => ({ gender: 'm', skin: pick(['#f1c9a5', '#c68a5e', '#7a4a2a', '#e0ac82']), hair: 'short', hairCol: '#1a1410', shirt: '#5a6a5a', pants: '#2a302a', hat: 'cap', capCol: '#3a443a' });
const armored = {
  id: 'armored', giver: 'fixer',
  brief: () => [['fixer', pick(['Armored truck just left the depot in ' + NAMES.docks + '. Stop it, crack it, don\'t torch it.', 'Payroll truck. Guards with guns. Ram it till it quits, then it\'s ours.'])]],
  start(M) {
    const dp = CITY.places.depot, sp = roadSpotNear(dp.x, dp.z, 10, 60) || roadSpotNear(G.player.x, G.player.z, 80, 200);
    M.truck = own(M, addCar('armored', sp[0], sp[1], sp[2], { ai: 'traffic', color: '#5a6a5a', mission: true, noDespawn: true, driverLook: SECURITY_LOOK() }));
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
      G.player.hold = { label: 'CRACKING THE DOORS', t: 0, dur: 6, x: bx, z: bz, r: 2.6, onFoot: true, done: () => {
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
      if (M.drill >= DRILL_TIME) { M.stage = 3; G.hud.progress = null; Snd.sfx('alarm'); toast('THE VAULT IS OPEN', '#7dff8a'); obj(M, 'GRAB THE CASH FROM THE VAULT'); }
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

export const JOB_DEFS = { stickup, cartheft, collections, pharmacy, deal, armored, bank };
export const jobInfo = id => JOBS.find(j => j.id === id);
export function cleanupJob(M) {
  if (!M) return;
  if (M.def.cleanup) M.def.cleanup(M);
  clearMarks();
  for (const t of M.owned || []) { if (t.C) { if (G.player.car === t) continue; removeCar(t); } else removePerson(t); }
  G.hud.objective = ''; G.hud.meter = null; G.actionLock = false; G.noCops = false; G.god = false; G.hud.carHp = null;
}
void fmt$;
