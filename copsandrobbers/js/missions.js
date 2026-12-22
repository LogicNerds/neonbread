// Robbers track: the first 5 story missions.
// Corner Store, Joyride, Collections, After Hours, Crossroads (the informant fork).
import { R, makeMarker, setTimeOfDay } from './gfx.js';
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$ } from './state.js';
import { NAMES, NBLK, SPOTS, blkMin, BLK } from './config.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { addPerson, addCar, removePerson, removeCar, setHeat, heatLevel, spawnRival, toast, laneSpot, randomLook, GANG_LOOK, dropCash, crime, clearHeat, HEAT, lis } from './world.js';
import { chopSpot } from './play.js';
import { enterRoom, ROOMS } from './interior.js';

// set by main.js: say(lines, done), choose(lines, options, cb), complete(M, result), fail(M, reason)
export const MX = { say: null, choose: null, complete: null, fail: null };

// ---------------------------------------------------------------- helpers
export function addMark(x, z, col) { const m = makeMarker(col); m.position.set(x, 0, z); R.scene.add(m); const k = { x, z, m }; G.markers.push(k); return k; }
export function moveMark(k, x, z) { k.x = x; k.z = z; k.m.position.set(x, 0, z); }
export function dropMark(k) { if (!k) return; R.scene.remove(k.m); const i = G.markers.indexOf(k); if (i >= 0) G.markers.splice(i, 1); }
export function clearMarks() { for (const k of G.markers) R.scene.remove(k.m); G.markers.length = 0; }
const near = (x, z, r) => { const [px, pz] = lis(); return dist2(px, pz, x, z) < r * r; };
const obj = (M, t) => { M.objective = t; G.hud.objective = t; };
// a lane point minD..maxD from (x,z)
function roadSpotNear(x, z, minD, maxD) {
  for (let k = 0; k < 60; k++) {
    const i = irand(0, NBLK), j = irand(0, NBLK), d = irand(0, 3);
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]][d];
    if (i + DIR[0] < 0 || i + DIR[0] > NBLK || j + DIR[1] < 0 || j + DIR[1] > NBLK) continue;
    const s = rand(12, 52), p = laneSpot(i, j, d, s);
    const dd = dist(p[0], p[1], x, z);
    if (dd >= minD && dd <= maxD) return [p[0], p[1], Math.atan2(DIR[0], DIR[1])];
  }
  return null;
}
function forceRival(x, z) {
  const sp = roadSpotNear(x, z, 30, 60);
  if (!sp || G.rivalOut) return;
  spawnRival(sp);
}
// mission people are tracked so a retry can clean them up
function own(M, thing) { (M.owned = M.owned || []).push(thing); return thing; }

// ---------------------------------------------------------------- 1. CORNER STORE
const cornerStore = {
  id: 'corner', title: 'CORNER STORE', giver: 'fixer',
  blurb: 'Your first stickup. Rob the corner store and get away.',
  brief: [
    ['fixer', 'You want in? Then prove it.'],
    ['fixer', 'Corner store in ' + NAMES.flats + '. Clerk\'s slow, register\'s fat.'],
    ['fixer', 'Point the gun, take the money, don\'t shoot anybody you don\'t have to.'],
    ['fixer', 'Then lose the cops and come back here. Cops follow you home, you don\'t have a home.'],
  ],
  start(M) {
    const w = G.save.weapons.pistol;
    if (!w.own || w.ammo < 12) { w.own = true; w.ammo = Math.max(w.ammo, 24); toast(NAMES.fixer + ' SLIPS YOU A PISTOL', '#ffd23a'); }
    G.player.weapon = 'pistol';
    M.store = CITY.stores.find(s => s.b[1] >= 3) || CITY.stores[0];   // a Flats store: no guard
    M.mark = addMark(M.store.x, M.store.z);
    obj(M, 'ROB THE CORNER STORE');
    M.stage = 0;
  },
  actions(M) {
    if (M.stage === 0 && !G.inside && near(M.store.x, M.store.z, 3) && !G.player.car) return [{
      label: 'GO INSIDE', pri: 5, fn: () => {
        obj(M, 'STICK UP THE CLERK. KEEP YOUR GUN ON THEM.');
        const rm = ROOMS.store; M.inMark = addMark(rm.ox + rm.register[0], rm.oz + rm.register[1] + 1.4);
        enterRoom('store', M.store, {
          guards: 0, payout: 450,
          onRobbed: () => { M.robbed = true; dropMark(M.inMark); obj(M, 'GET OUT OF THERE'); },
          onExit: () => { dropMark(M.inMark); if (M.robbed && M.stage === 0) { M.stage = 1; M.t = 0; dropMark(M.mark); } else if (!M.robbed) obj(M, 'ROB THE CORNER STORE'); },
        });
      }
    }];
    return [];
  },
  update(M, dt) {
    if (G.inside) return;
    M.t = (M.t || 0) + dt;
    if (M.stage === 1 && M.t > 2.5) {
      M.stage = 2;
      forceRival(M.store.x, M.store.z);
      MX.say([['rival', 'Rookie mistake. Silent alarm, kid. Every store on this block has one.'], ['rival', 'Hands where I can see them.'], ['fixer', '(on the phone) Is that ' + NAMES.rival + '? Run. Lose him, then get back to the safe house.']]);
      obj(M, 'LOSE THE HEAT');
    }
    if (M.stage === 2 && heatLevel() === 0 && G.heat < 0.5) { M.stage = 3; M.mark = addMark(CITY.places.safehouse.x, CITY.places.safehouse.z); obj(M, 'GET BACK TO THE SAFE HOUSE'); }
    if (M.stage === 3 && heatLevel() >= 1) { M.stage = 2; dropMark(M.mark); obj(M, 'LOSE THE HEAT'); }
  },
  onEnterSafe(M) { if (M.stage === 3) { MX.complete(M, { paid: 450, rep: 5, lines: [['fixer', 'Not bad. You didn\'t cry. ' + NAMES.boss + ' might have work for you.']] }); return true; } return false; },
  reward: { rep: 5 },
};

// ---------------------------------------------------------------- 2. JOYRIDE
const joyride = {
  id: 'joyride', title: 'JOYRIDE', giver: 'chop',
  blurb: 'Steal a cherry muscle car downtown and deliver it to the chop shop. Don\'t wreck it.',
  brief: [
    ['chop', 'Some gym guy downtown parks a cherry muscle car out front every night. Like it\'s a museum.'],
    ['chop', 'Bring it to my shop in ' + NAMES.flats + '. No scratches.'],
    ['chop', '...Okay. A FEW scratches. You wreck it, you don\'t get paid.'],
  ],
  start(M) {
    const g = CITY.places.gym;
    const x = g.x + 3.2, z = g.z + 3;   // parking lane of the road east of the gym
    M.car = own(M, addCar('muscle', x, z, 0, { ai: 'parked', color: '#b01818', mission: true, noDespawn: true }));
    M.mark = addMark(x, z);
    M.stage = 0;
    obj(M, 'STEAL THE CHERRY MUSCLE CAR DOWNTOWN');
    M.usesChop = true;
  },
  onEnterCar(M, c) {
    if (c !== M.car) return;
    if (M.stage === 0) { M.stage = 1; Snd.sfx('alarm'); toast('CAR ALARM!', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); }
    dropMark(M.mark); const s = chopSpot(); M.mark = addMark(s.x, s.z);
    obj(M, 'DELIVER IT TO ' + NAMES.chop + ' IN ' + NAMES.flats + ' (DON\'T WRECK IT)');
  },
  onExitCar(M, c) { if (c === M.car && !c.dead) { dropMark(M.mark); M.mark = addMark(c.x, c.z); obj(M, 'GET BACK IN THE CAR'); } },
  actions(M) {
    const c = M.car, s = chopSpot();
    if (G.player.car === c && dist2(c.x, c.z, s.x, s.z) < 49) {
      if (heatLevel() >= 1) return [{ label: NAMES.chop + ': "NOT WHILE IT\'S HOT. LOSE THE COPS."', pri: 5, fn: () => Snd.sfx('deny') }];
      return [{ label: 'DELIVER THE CAR', pri: 5, fn: () => {
        const k = c.hp / c.hpMax, pay = Math.round(1200 * Math.min(1, k + 0.2) / 10) * 10;
        MX.complete(M, { cash: pay, rep: 5, lines: [['chop', k > 0.85 ? 'Look at that. Not a scratch. You\'re hired.' : 'You call that "a few scratches"? ...Fine. Here.']] });
      } }];
    }
    return [];
  },
  update(M, dt) {
    const c = M.car;
    if (c.dead || c.burning > 0) { MX.fail(M, 'YOU WRECKED THE CAR'); return; }
    if (c.hp < c.hpMax * 0.4) { MX.fail(M, 'YOU WRECKED THE CAR'); return; }
    if (G.player.car !== c && M.stage >= 1) moveMark(M.mark, c.x, c.z);
    G.hud.carHp = c.hp / c.hpMax;
  },
  cleanup(M) { G.hud.carHp = null; },
};

// ---------------------------------------------------------------- 3. COLLECTIONS
const collections = {
  id: 'collections', title: 'COLLECTIONS', giver: 'boss',
  blurb: 'Three people owe ' + NAMES.boss + '. Collect. How is up to you.',
  brief: [
    ['boss', 'So you\'re the new one. ' + NAMES.fixer + ' says you don\'t panic.'],
    ['boss', 'Three people owe me. Today they pay.'],
    ['boss', 'How you collect is your business. Just don\'t come back light.'],
  ],
  start(M) {
    M.got = 0; M.d = [];
    CITY.debtors.forEach((s, i) => {
      const p = own(M, addPerson('debtor', s.x, s.z, randomLook(), { state: 'stand', home: [s.x, s.z], mission: true, noDespawn: true, cash: 0 }));
      p.noFlee = true; p.faceP = true;
      M.d.push({ p, mark: addMark(s.x, s.z, 0xff8a2a), done: false, run: false });
    });
    obj(M, 'COLLECT FROM 3 PEOPLE (0/3)');
  },
  actions(M) {
    if (G.hud.meter) return [];
    for (const d of M.d) {
      if (d.done || d.run || d.p.dead) continue;
      if (!G.player.car && near(d.p.x, d.p.z, 2.4)) return [{ label: 'LEAN ON THEM', pri: 5, fn: () => startLean(M, d) }];
    }
    const bar = CITY.places.bar;
    if (M.got >= 3 && !G.player.car && near(bar.x, bar.z, 3)) return [{ label: 'HAND OVER THE MONEY', pri: 5, fn: () => MX.complete(M, { cash: 600, rep: 8, crewTrust: 5, lines: [['boss', 'All of it? ...Huh. Here\'s your cut. Don\'t spend it all on sneakers.']] }) }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'lean') {
      m.pos += m.dir * dt * m.speed; if (m.pos > 1) { m.pos = 1; m.dir = -1; } if (m.pos < 0) { m.pos = 0; m.dir = 1; }
      if (m.wait > 0) m.wait -= dt;   // the press that opened the meter doesn't count
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('punch'); G.shake = 0.15; m.zone = newZone(0.2); m.speed += 0.25; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; const d = m.d; d.done = true; dropMark(d.mark); M.got++; Snd.sfx('cash'); toast('THEY PAID (' + M.got + '/3)', '#7dff8a'); afterGot(M); } }
        else { G.hud.meter = null; G.actionLock = false; const d = m.d; d.run = true; d.p.noFlee = false; d.p.home = null; d.p.state = 'flee'; d.p.flee = 30; d.p.fx = G.player.x; d.p.fz = G.player.z; toast('THEY BOLTED! KNOCK THEM DOWN', '#ff6a6a'); Snd.sfx('deny'); }
      }
      if (G.hud.meter && !near(m.d.p.x, m.d.p.z, 3.5)) { G.hud.meter = null; G.actionLock = false; }
    }
    for (const d of M.d) {
      if (d.done) continue;
      if (d.run || d.p.dead || d.p.knock > 0) {
        // knocked down (or worse): they drop the envelope
        if ((d.p.dead || d.p.knock > 0) && !d.dropped) {
          d.dropped = true; d.p.knock = Math.max(d.p.knock, 2.5);
          dropMark(d.mark); d.mark = null;
          const pk = dropCash(d.p.x + 0.6, d.p.z, 0, { env: true, label: 'GOT THE ENVELOPE', onPick: () => { d.done = true; M.got++; toast('COLLECTED (' + M.got + '/3)', '#7dff8a'); afterGot(M); } });
          d.pk = pk;
        }
        if (d.mark) moveMark(d.mark, d.p.x, d.p.z);
      }
    }
    if (M.got < 3) G.hud.objective = M.objective = 'COLLECT FROM 3 PEOPLE (' + M.got + '/3)';
  },
  cleanup(M) { G.hud.meter = null; G.actionLock = false; },
};
function newZone(w) { const a = rand(0.1, 0.9 - w); return [a, a + w]; }
function startLean(M, d) {
  G.actionLock = true;
  d.p.a = Math.atan2(G.player.x - d.p.x, G.player.z - d.p.z);
  G.hud.meter = { kind: 'lean', wait: 0.3, d, pos: 0, dir: 1, speed: 1.1, zone: newZone(0.24), hits: 0, need: 3, label: 'LEAN ON THEM: PRESS ACTION IN THE RED', col: '#ff3a3a' };
  MX.say([['player', pick(['Pay up. Now.', NAMES.boss + ' sent me. You know why.', 'We can do this easy or we can do this ugly.'])], ['debtor', pick(['I-I just need another week!', 'Whoa, whoa. Who even are you?', 'Tell ' + NAMES.boss + ' I\'m good for it!'])]]);
}
function afterGot(M) {
  if (M.got >= 3) { const b = CITY.places.bar; M.barMark = addMark(b.x, b.z); obj(M, 'BRING THE MONEY TO ' + NAMES.bar); }
}

// ---------------------------------------------------------------- 4. AFTER HOURS
const afterHours = {
  id: 'afterhours', title: 'AFTER HOURS', giver: 'fixer', night: true,
  blurb: 'Night break-in at the pharmacy. Pick the lock, grab the stock, survive what comes next.',
  brief: [
    ['fixer', 'Pharmacy downtown. After close.'],
    ['fixer', 'Pick the lock on the side door, grab the stock, get out. Pills move faster than cash.'],
    ['fixer', 'And bring a bigger gun if you got one. Downtown cops actually show up.'],
  ],
  start(M) {
    setTimeOfDay(true);
    M.ph = CITY.places.pharmacy;
    M.mark = addMark(M.ph.x, M.ph.z);
    M.stage = 0;
    obj(M, 'PICK THE LOCK ON THE PHARMACY DOOR');
  },
  actions(M) {
    if (G.hud.meter) return [];
    if (M.stage === 0 && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'PICK THE LOCK', pri: 5, fn: () => {
      G.actionLock = true;
      G.hud.meter = { kind: 'pick', wait: 0.3, pos: 0, dir: 1, speed: 0.9, zone: newZone(0.16), hits: 0, need: 3, label: 'PICK THE LOCK: PRESS ACTION IN THE GOLD', col: '#ffd23a' };
    } }];
    if (M.stage === 1 && !G.inside && !G.player.car && near(M.ph.x, M.ph.z, 2.6)) return [{ label: 'GO BACK INSIDE', pri: 5, fn: () => enterPharmacy(M) }];
    return [];
  },
  update(M, dt) {
    const m = G.hud.meter;
    if (m && m.kind === 'pick') {
      m.pos += m.dir * dt * m.speed; if (m.pos > 1) { m.pos = 1; m.dir = -1; } if (m.pos < 0) { m.pos = 0; m.dir = 1; }
      if (m.wait > 0) m.wait -= dt;   // the press that opened the meter doesn't count
      else if (In.actionE) {
        if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= 3) { G.hud.meter = null; G.actionLock = false; M.stage = 1; toast('YOU\'RE IN', '#7dff8a'); enterPharmacy(M); } }
        else { m.hits = Math.max(0, m.hits - 1); Snd.sfx('pinfail'); G.heat = Math.min(0.9, G.heat + 0.25); m.zone = newZone(0.16); toast('PIN SLIPPED', '#ff6a6a'); }
      }
      if (!near(M.ph.x, M.ph.z, 3.5)) { G.hud.meter = null; G.actionLock = false; }
    }
    if (M.stage === 2 && !G.inside) {
      M.t += dt;
      if (M.t > 1.5 && !M.said) {
        M.said = true;
        forceRival(M.ph.x, M.ph.z);
        MX.say([['rival', 'A pharmacy. At two in the morning.'], ['rival', 'You\'re getting bolder. And dumber. Put the bag down.']]);
      }
      if (heatLevel() === 0 && G.heat < 0.5 && M.said) { M.stage = 3; M.mark = addMark(CITY.places.safehouse.x, CITY.places.safehouse.z); obj(M, 'GET BACK TO THE SAFE HOUSE'); }
    }
    if (M.stage === 3 && heatLevel() >= 1) { M.stage = 2; dropMark(M.mark); obj(M, 'LOSE THE HEAT'); }
  },
  onEnterSafe(M) { if (M.stage === 3) { MX.complete(M, { cash: 300, rep: 10, product: { pills: 10 }, lines: [['fixer', 'Ten bags of pills. That\'s a week of corners. Nice work.']] }); return true; } return false; },
  cleanup(M) { G.hud.meter = null; G.actionLock = false; setTimeOfDay(false); },
};
function enterPharmacy(M) {
  obj(M, 'GRAB THE STOCK AT THE COUNTER. WATCH OUT FOR THE GUARD.');
  const rm = ROOMS.pharmacy; dropMark(M.inMark); M.inMark = addMark(rm.ox + rm.stock[0], rm.oz + rm.stock[1]);
  enterRoom('pharmacy', M.ph, { closed: true, dim: true, guards: 1, stock: { label: 'GRAB THE STOCK', hold: 'CLEANING OUT THE SHELVES', dur: 5, done: () => grabbed(M) }, onExit: () => { dropMark(M.inMark); M.inMark = null; } });
}
function grabbed(M) {
  dropMark(M.mark); dropMark(M.inMark); M.inMark = null; M.stage = 2; M.t = 0;
  Snd.sfx('alarm'); toast('+10 PILLS', '#7dff8a');
  setHeat(3);
  obj(M, 'GET OUT. LOSE THE HEAT.');
}

// ---------------------------------------------------------------- 5. CROSSROADS
const crossroads = {
  id: 'crossroads', title: 'CROSSROADS', giver: 'boss',
  blurb: 'A big buy at the old warehouse. You watch ' + NAMES.fixer + '\'s back.',
  brief: [
    ['boss', 'Big buy tonight. Old warehouse by the tracks.'],
    ['boss', NAMES.fixer + ' carries the money. You watch his back.'],
    ['boss', 'Anything goes sideways, you make it go straight again.'],
  ],
  start(M) {
    const w = CITY.places.warehouse;
    M.w = w;
    M.fixer = own(M, addPerson('npc', w.x + 1.5, w.z + 2, { gender: 'm', skin: '#7a4a2a', hair: 'buzz', hairCol: '#1a1410', shirt: '#2a2a2e', top: 'track', pants: '#1a1a1e', neck: 'chain' }, { state: 'stand', home: [w.x + 1.5, w.z + 2], mission: true, noDespawn: true }));
    M.fixer.invuln = true; M.fixer.noFlee = true; M.fixer.faceP = true;
    M.mark = addMark(w.x, w.z);
    M.stage = 0;
    obj(M, 'MEET ' + NAMES.fixer + ' AT THE OLD WAREHOUSE');
  },
  update(M, dt) {
    const w = M.w;
    if (M.stage === 0 && near(w.x, w.z, 5) && !G.player.car) {
      if (heatLevel() >= 1) { obj(M, 'YOU BROUGHT COPS. LOSE THE HEAT FIRST'); return; }
      M.stage = 1; dropMark(M.mark); M.noHeat = true; G.noCops = true;
      MX.say([['fixer', 'You\'re late. They\'re later. They\'re NEVER late.'], ['fixer', '...I don\'t like this.']], () => {
        // the "sellers" walk in from both sides
        M.gang = [];
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI - Math.PI / 2 + (w.a || 0);
          const x = w.x + Math.sin(a) * 16 + rand(-2, 2), z = w.z + Math.cos(a) * 16 + rand(-2, 2);
          const g = own(M, addPerson('gang', x, z, GANG_LOOK(), { mission: true, noDespawn: true, weapon: i === 2 ? 'smg' : 'pistol', cash: irand(40, 120) }));
          g.enemy = true; g.home = [x, z]; M.gang.push(g);
        }
        MX.say([['gang', 'Change of plans. We take the money. AND the product.'], ['fixer', 'It\'s a setup! Get down!']], () => {
          M.stage = 2; M.gang.forEach(g => { g.aggro = true; });
          M.fixer.home = [w.door.x + Math.sin(w.a) * 0.6, w.door.z + Math.cos(w.a) * 0.6];
        });
      });
    }
    if (M.stage === 2) {
      const left = M.gang.filter(g => !g.dead).length;
      obj(M, 'DEAL WITH THE SETUP (' + (5 - left) + '/5)');
      if (left === 0) {
        M.stage = 3; M.t = 0; G.god = true;
        M.noHeat = false; G.noCops = false;
        Snd.sfx('alarm');
        setHeat(5);
        // they were waiting around the corner
        forceRival(w.x, w.z);
        for (let i = 0; i < 2; i++) { const sp = roadSpotNear(w.x, w.z, 15, 40); if (sp) { const c = own(M, addCar('cruiser', sp[0], sp[1], sp[2], { ai: 'cop', mission: true })); c.responder = true; c.lights = true; c.driver = 'npc'; c.m.head.visible = true; } }
        obj(M, '...SIRENS?');
      }
    }
    if (M.stage === 3) {
      M.t += dt;
      if (M.t > 4) {
        M.stage = 4;
        MX.say([['rival', 'Drop it. NOW.'], ['rival', 'Five bodies and a bag of money. You had a busy night.']], () => interrogation(M));
      }
    }
  },
  cleanup(M) { G.god = false; G.noCops = false; },
};
function interrogation(M) {
  G.hud.fade = 1;
  MX.say([
    ['narrator', 'PINCHED.'],
    ['narrator', 'A room with no windows. A table bolted to the floor. ' + NAMES.rival + ' takes his time with his coffee.'],
    ['rival', NAMES.fixer + ' is in the next room. He\'s singing like it\'s karaoke night.'],
    ['rival', 'Here\'s the thing. I don\'t want you. I want ' + NAMES.boss + '. I want whoever set up that warehouse.'],
    ['rival', 'So. You keep running jobs. You tell me what\'s coming. Nobody ever knows.'],
    ['rival', 'Or you go down for five bodies. Your call.'],
  ], () => {
    MX.choose([['rival', 'Well?']], ['TAKE THE DEAL', 'KEEP YOUR MOUTH SHUT'], i => {
      const s = G.save;
      if (i === 0) {
        s.path = 'informant'; s.copTrust = 20; s.suspicion = 0;
        MX.say([['rival', 'Smart. Officially? You made bail.'], ['rival', 'Unofficially, you\'re mine. Call me from the safe house when you hear something.'], ['narrator', 'You\'re out by morning. ' + NAMES.fixer + ' never comes out of the next room. Nobody asks you why.']],
          () => { G.hud.fade = 0; MX.complete(M, { rep: 5, path: 'informant', title: 'YOU TOOK THE DEAL', lines: [] }); });
      } else {
        s.path = 'criminal'; s.rep += 15; s.crewTrust = Math.min(100, s.crewTrust + 15);
        MX.say([['rival', 'Have it your way.'], ['rival', 'You\'ll be back in this chair. And next time I won\'t be asking.'], ['narrator', 'Eleven hours in a cell. ' + NAMES.boss + '\'s lawyer gets you out. Word gets around fast: you don\'t talk.']],
          () => { G.hud.fade = 0; MX.complete(M, { rep: 5, path: 'criminal', title: 'YOU KEPT YOUR MOUTH SHUT', lines: [] }); });
      }
    });
  });
}

export const MISSIONS = [cornerStore, joyride, collections, afterHours, crossroads];

export function cleanupMission(M) {
  if (!M) return;
  if (M.def.cleanup) M.def.cleanup(M);
  clearMarks();
  for (const t of M.owned || []) { if (t.C) { if (G.player.car === t) continue; removeCar(t); } else removePerson(t); }
  G.hud.objective = ''; G.hud.meter = null; G.actionLock = false; G.noCops = false; G.god = false; G.hud.carHp = null;
}
void BLK; void SPOTS; void blkMin; void crime; void clearHeat; void HEAT; void fmt$;
