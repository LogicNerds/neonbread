// Street jobs (open world): repeatable, picked from the phone or at home. No story, no ending.
// Store Stickup, Car Theft, Collections, Pharmacy Break-in, The Buy. Pay scales with your level.
import { R, makeMarker, setTimeOfDay } from './gfx.js';
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$ } from './state.js';
import { NAMES, NBX, NBZ, JOBS, CARS } from './config.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { driveTraffic, addPerson, addCar, removePerson, removeCar, setHeat, heatLevel, spawnRival, toast, laneSpot, randomLook, GANG_LOOK, dropCash, lis } from './world.js';
import { chopSpot, exitCar } from './play.js';
import { enterRoom, ROOMS } from './interior.js';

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

// ---------------------------------------------------------------- STORE STICKUP
const stickup = {
  id: 'stickup', giver: 'fixer',
  brief: () => [['fixer', pick(['Register\'s fat this time of day. Go get it.', 'Corner store. In, out, gone.', 'Easy money. Don\'t get cute in there.'])]],
  start(M) {
    const open = CITY.stores.filter(s => !(s.cool > G.t));
    M.store = pick(open.length ? open : CITY.stores);
    M.mark = addMark(M.store.x, M.store.z);
    obj(M, 'ROB THE ' + (M.store.b[1] < 3 ? 'DOWNTOWN' : 'FLATS') + ' CORNER STORE' + (M.store.b[1] < 3 ? ' (IT HAS A GUARD)' : ''));
    M.pay = payOf(irand(250, 450));
  },
  actions(M) {
    if (!M.robbed && !G.inside && !G.player.car && near(M.store.x, M.store.z, 3)) return [{ label: 'GO INSIDE', pri: 5, fn: () => {
      const rm = ROOMS.store; M.inMark = addMark(rm.ox + rm.register[0], rm.oz + rm.register[1] + 1.4);
      obj(M, 'STICK UP THE CLERK. KEEP YOUR GUN ON THEM.');
      enterRoom('store', M.store, {
        guards: M.store.b[1] < 3 ? 1 : 0, payout: M.pay,
        onRobbed: () => { M.robbed = true; M.store.cool = G.t + 300; dropMark(M.inMark); obj(M, 'GET OUT AND LOSE THE HEAT'); },
        onExit: () => { dropMark(M.inMark); if (M.robbed) dropMark(M.mark); else obj(M, 'ROB THE CORNER STORE'); },
      });
    } }];
    return [];
  },
  update(M) { if (M.robbed) getAway(M, 0, { paid: M.pay }); },
};

// ---------------------------------------------------------------- CAR THEFT
const cartheft = {
  id: 'cartheft', giver: 'chop',
  brief: () => [['chop', pick(['Got a buyer for a car parked downtown. Bring it to me clean.', 'Need one more for an order. You wreck it, you don\'t get paid.', 'Pretty car, ugly owner. Go get it.'])]],
  start(M) {
    const L = G.save.level, type = pick(L >= 12 ? ['muscle', 'sedan', 'van'] : L >= 6 ? ['sedan', 'pickup', 'muscle'] : ['hatch', 'sedan', 'pickup']);
    const spots = CITY.parking.filter(s => !s.car && s.z < -10);
    const sp = pick(spots.length ? spots : CITY.parking);
    M.car = own(M, addCar(type, sp.x, sp.z, sp.a, { ai: 'parked', color: pick(['#b01818', '#e8c030', '#1a6ae8', '#e8e8e8', '#101010']), mission: true, noDespawn: true }));
    M.base = Math.max(600, CARS[type].sell * 3);
    M.mark = addMark(sp.x, sp.z);
    obj(M, 'STEAL THE MARKED ' + CARS[type].name + ' DOWNTOWN');
    M.usesChop = true;
  },
  onEnterCar(M, c) {
    if (c !== M.car) return;
    if (!M.stolen) { M.stolen = true; Snd.sfx('alarm'); toast('CAR ALARM!', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); }
    dropMark(M.mark); const s = chopSpot(); M.mark = addMark(s.x, s.z);
    obj(M, 'DELIVER IT TO ' + NAMES.chop + ' IN ' + NAMES.flats + ' (DON\'T WRECK IT)');
  },
  onExitCar(M, c) { if (c === M.car && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); obj(M, 'GET BACK IN THE CAR'); } },
  actions(M) {
    const c = M.car, s = chopSpot(); if (!c) return [];
    if (G.player.car === c && dist2(c.x, c.z, s.x, s.z) < 49) {
      if (heatLevel() >= 1) return [{ label: NAMES.chop + ': "NOT WHILE IT\'S HOT. LOSE THE COPS."', pri: 5, fn: () => Snd.sfx('deny') }];
      return [{ label: 'DELIVER THE CAR', pri: 5, fn: () => { const k = c.hp / c.hpMax; exitCar(true); removeCar(c); M.car = null; MX.complete(M, { cash: payOf(M.base * Math.min(1, k + 0.15)) }); } }];   // [CHOP] takes the car into his garage
    }
    return [];
  },
  update(M) {
    const c = M.car; if (!c) return;
    if (c.dead || c.burning > 0 || c.hp < c.hpMax * 0.4) { MX.fail(M, 'YOU WRECKED THE CAR'); return; }
    if (G.player.car !== c && M.stolen) moveMark(M.mark, c.x, c.z);
    G.hud.carHp = c.hp / c.hpMax;
  },
  cleanup() { G.hud.carHp = null; },
};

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
  enterRoom('pharmacy', M.ph, { closed: true, dim: true, guards: 1 + (G.save.level >= 15 ? 1 : 0), stock: { label: 'GRAB THE STOCK', hold: 'CLEANING OUT THE SHELVES', dur: 5, done: () => grabbed(M) }, onExit: () => { dropMark(M.inMark); M.inMark = null; } });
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
