// Street opportunities: little things that pop up around the city every few minutes when you're not on a job.
// A toast + a cyan map marker; it goes away after 90s if you don't get within 30 units. Five kinds:
// keys in it, high roller, ATM refill, deal gone bad, dropped package.
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$ } from './state.js';
import { NAMES, HOOD_NAME, hoodAt, WEAPONS } from './config.js';
import { Snd } from './audio.js';
import { addPerson, addCar, removePerson, removeCar, setHeat, toast, randomLook, GANG_LOOK, dropCash, lis, fire } from './world.js';
import { addMark, moveMark, dropMark } from './jobs.js';

const OPP_COL = 0x3ae0ff;
const lvlMul = () => 1 + 0.07 * (G.save.level - 1);
const money = (a, b) => Math.round(irand(a, b) * lvlMul() / 10) * 10;
const near = (x, z, r) => { const [px, pz] = lis(); return dist2(px, pz, x, z) < r * r; };
const SECURITY = () => ({ gender: 'm', skin: pick(['#f1c9a5', '#c68a5e', '#7a4a2a', '#e0ac82']), hair: 'short', hairCol: '#1a1410', shirt: '#5a6a5a', pants: '#2a302a', hat: 'cap', capCol: '#3a443a' });

let nextT = rand(150, 240);
// a place (store, diner...) 60-200 units away, outside
function placeAway(names) {
  const all = Object.values(CITY.places).filter(P => P && !P.alley && P.a != null && (!names || names.some(n => (P.name || '').startsWith(n))));
  const ok = all.filter(P => !near(P.x, P.z, 60) && near(P.x, P.z, 200));
  return ok.length ? pick(ok) : all.length ? pick(all) : null;
}
function sidewalkAway(test) {
  for (let k = 0; k < 80; k++) {
    const l = pick(CITY.loops), e = irand(0, 3), a = l[e], b = l[(e + 1) % 4], t = rand(0.25, 0.75);
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (!near(x, z, 60) && near(x, z, 200) && (!test || test(x, z))) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x, z, dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L }; }
  }
  return null;
}
const own = (O, t) => { O.owned.push(t); return t; };
const curb = (P, side) => { const a = P.a || 0; return { x: P.x + Math.sin(a) * 4 + Math.cos(a) * side, z: P.z + Math.cos(a) * 4 - Math.sin(a) * side, a: a + Math.PI / 2 }; };

const KINDS = {
  // a nice car left running outside a shop: it's yours (keep it or sell it to [CHOP])
  keys: { setup(O) {
    const P = placeAway(['store', 'diner', 'pizza', 'taco', 'laundromat', 'pharmacy']); if (!P) return false;
    const c = curb(P, 4);
    O.car = own(O, addCar(G.save.level >= 10 ? 'muscle' : pick(['sedan', 'muscle', 'pickup']), c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true }));
    O.x = c.x; O.z = c.z; O.msg = 'SOMEBODY LEFT THEIR CAR RUNNING IN ' + HOOD_NAME[hoodAt(c.x, c.z)];
    return true;
  }, obj: () => 'TAKE THE CAR THAT\'S LEFT RUNNING',
  onEnterCar(O, c) { if (c === O.car) end(O, 'THE CAR\'S YOURS. KEEP IT OR SELL IT TO ' + NAMES.chop); },
    update(O) { if (O.car.dead) end(O, null, 'THE CAR GOT WRECKED'); } },
  // a drunk high roller stumbling out of the nightclub or golf club: big cash on him
  roller: { setup(O) {
    const P = CITY.places[pick(['nightclub', 'golf'])] || placeAway(); if (!P) return false;
    const look = Object.assign(randomLook(), { top: 'leather', neck: 'chain', hat: null });
    O.p = own(O, addPerson('ped', P.x, P.z, look, { mission: true, noDespawn: true, cash: money(600, 1500) }));
    O.p.walkSpd = 0.9; O.cash0 = O.p.cash; O.x = P.x; O.z = P.z; O.msg = 'A DRUNK HIGH ROLLER JUST LEFT THE ' + (P.name === 'golf' ? 'GOLF CLUB' : 'NIGHTCLUB') + '. HIS POCKETS ARE FULL';
    return true;
  }, obj: () => 'MUG THE DRUNK HIGH ROLLER (LEATHER JACKET, GOLD CHAIN)',
  update(O, dt) {
    const p = O.p; moveMark(O.mark, p.x, p.z); O.x = p.x; O.z = p.z;
    if (Math.random() < dt * 0.6) p.a += rand(-0.8, 0.8);   // stumbling
    if (p.cash === 0) end(O, '+' + fmt$(O.cash0) + ' OFF THE HIGH ROLLER');
    else if (p.dead) end(O, 'HIS CASH IS ON THE GROUND. GRAB IT');
  } },
  // a guard restocking an ATM outside a store. Stick him up: a fat bag of cash and 2 stars
  atm: { setup(O) {
    const P = placeAway(['store']); if (!P) return false;
    const a = P.a || 0, gx = P.x + Math.cos(a) * 2.2, gz = P.z - Math.sin(a) * 2.2, c = curb(P, -3);
    own(O, addCar('van', c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true, color: '#e8e8e8' })).noEnter = true;
    O.g = own(O, addPerson('npc', gx, gz, SECURITY(), { state: 'stand', home: [gx, gz], mission: true, noDespawn: true, weapon: 'pistol' }));
    O.g.faceP = true; O.g.noFlee = true;
    O.x = gx; O.z = gz; O.amt = money(1500, 3000); O.msg = 'AN ATM IS BEING REFILLED OUTSIDE A STORE IN ' + HOOD_NAME[hoodAt(gx, gz)];
    return true;
  }, obj: O => O.robbed ? 'GRAB THE CASH BAG' : 'STICK UP THE ATM GUARD (GUN OUT)',
  actions(O) {
    const g = O.g, pl = G.player;
    if (O.robbed || g.dead || pl.car || dist(pl.x, pl.z, g.x, g.z) > 3) return [];
    if (['fists', 'bottle'].includes(pl.weapon)) return [{ label: 'YOU NEED A GUN OUT', pri: 6, fn: () => Snd.sfx('deny') }];
    return [{ label: 'STICK UP THE ATM GUARD', pri: 6, fn: () => { O.robbed = true; g.state = 'handsup'; g.t2 = 2.2; g.noFlee = false; g.home = null; Snd.sfx('scream', 0.6); drop(O); } }];
  }, update(O) {
    if (!O.robbed && O.g.dead) { O.robbed = true; drop(O); }
    if (O.bagged) end(O, '+' + fmt$(O.amt) + ' FROM THE ATM · NOW LOSE THE STARS');
  } },
  // two crews shooting it out over a bag of product. Wait it out, or walk in. Grab the bag
  deal: { setup(O) {
    const S = sidewalkAway((x, z) => ['flats', 'docks'].includes(hoodAt(x, z))) || sidewalkAway(); if (!S) return false;
    O.x = S.x; O.z = S.z; O.a = []; O.b = [];
    const blue = () => Object.assign(GANG_LOOK(), { gang: '#2a8ad8' }), red = () => Object.assign(GANG_LOOK(), { gang: '#d42a2a' });
    for (let i = 0; i < 2; i++) {
      // the two crews face off along the sidewalk, 7 units each side of the bag
      const ox = -S.dz * (i - 0.5) * 2, oz = S.dx * (i - 0.5) * 2;
      O.a.push(own(O, addPerson('gang', S.x - S.dx * 7 + ox, S.z - S.dz * 7 + oz, blue(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })));
      O.b.push(own(O, addPerson('gang', S.x + S.dx * 7 + ox, S.z + S.dz * 7 + oz, red(), { mission: true, noDespawn: true, weapon: i ? 'smg' : 'pistol', cash: irand(40, 120) })));
    }
    for (const g of O.a.concat(O.b)) { g.enemy = true; g.home = null; g.hp *= 0.6; }
    const n = irand(4, 8);
    O.bag = dropCash(S.x, S.z, 0, { env: true, label: 'GOT THE PRODUCT (' + n + ')', onPick: () => { const k = Math.random() < 0.5 ? 'weed' : 'pills'; G.save.product[k] += n; O.got = '+' + n + ' ' + k.toUpperCase(); O.bagged = true; } });
    O.msg = 'A DEAL WENT BAD IN ' + HOOD_NAME[hoodAt(S.x, S.z)] + '. THERE\'S A BAG ON THE GROUND';
    O.t = 0;
    return true;
  }, obj: O => O.a.concat(O.b).some(g => g.mad && !g.dead) ? 'THEY SAW YOU. GRAB THE BAG' : 'GRAB THE BAG. LET THE CREWS FINISH EACH OTHER OFF, OR WALK IN',
  update(O, dt) {
    O.t += dt;
    // the two sides trade shots until one side is down (or you walk in: then they all turn on you)
    // getting shot by the other side doesn't make them come for you; you walking up does
    const close = near(O.x, O.z, 18);
    for (const g of O.a.concat(O.b)) if (!g.dead && g.aggro && !close && !g.mad) { g.aggro = false; g.state = null; }
    if (close) for (const g of O.a.concat(O.b)) g.mad = true;
    const A = O.a.filter(g => !g.dead && !g.aggro), B = O.b.filter(g => !g.dead && !g.aggro);
    if (A.length && O.b.some(g => !g.dead) && Math.random() < dt * 1.4) { const s = pick(A), t = pick(O.b.filter(g => !g.dead)); shoot(s, t); }
    if (B.length && O.a.some(g => !g.dead) && Math.random() < dt * 1.4) { const s = pick(B), t = pick(O.a.filter(g => !g.dead)); shoot(s, t); }
    if (O.bagged) end(O, O.got + ' FROM THE BAD DEAL');
    else if (O.t > 150) end(O, null, 'SOMEBODY ELSE GOT THE BAG');
  } },
  // a courier got clipped by a car; his package is in the street. First one there gets it, then his buddies show up
  package: { setup(O) {
    const S = sidewalkAway(); if (!S) return false;
    O.x = S.x; O.z = S.z;
    O.p = own(O, addPerson('ped', S.x + 1.2, S.z, randomLook(), { mission: true, noDespawn: true }));
    O.p.knock = 20;
    O.amt = money(800, 2000);
    O.bag = dropCash(S.x, S.z + 0.8, 0, { env: true, label: 'GOT THE PACKAGE', onPick: () => {
      G.save.cash += O.amt; toast('THERE WAS ' + fmt$(O.amt) + ' IN IT', '#7dff8a'); O.bagged = true; O.buds = [];
      Snd.sfx('alarm', 0.3); toast('HIS BUDDIES ARE COMING', '#ff6a6a');
      for (let i = 0; i < 2 + (G.save.level >= 8 ? 1 : 0); i++) { const a = rand(0, Math.PI * 2), g = own(O, addPerson('gang', S.x + Math.sin(a) * 26, S.z + Math.cos(a) * 26, GANG_LOOK(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; O.buds.push(g); }
    } });
    O.msg = 'A COURIER GOT CLIPPED BY A CAR IN ' + HOOD_NAME[hoodAt(S.x, S.z)] + '. HIS PACKAGE IS IN THE STREET';
    return true;
  }, obj: O => O.bagged ? 'HIS BUDDIES ARE COMING: TAKE THEM OUT OR GET AWAY' : 'GRAB THE COURIER\'S PACKAGE',
  update(O) {
    if (!O.bagged) return;
    const left = O.buds.filter(g => !g.dead), [px, pz] = lis();
    if (!left.length) end(O, '+' + fmt$(O.amt) + ' · HIS BUDDIES ARE DOWN');
    else if (left.every(g => dist(g.x, g.z, px, pz) > 70)) end(O, '+' + fmt$(O.amt) + ' · YOU GOT AWAY');
  } },
};
function shoot(s, t) {
  s.a = Math.atan2(t.x - s.x, t.z - s.z);
  fire(s, s.weapon || 'pistol', s.x + Math.sin(s.a) * 0.5, 1.35, s.z + Math.cos(s.a) * 0.5, t.x, 1.1, t.z, 2.2);
}
function drop(O) {
  setHeat(Math.max(G.heat, 2)); Snd.sfx('alarm');
  O.bag = dropCash(O.g.x + 0.8, O.g.z, 0, { env: true, label: 'ATM CASH +' + fmt$(O.amt), onPick: () => { G.save.cash += O.amt; O.bagged = true; } });
}
// the opportunity is over: its marker goes; people and cars are left to the city (they despawn when far)
// the opportunity is over. done = what you got (a clear DONE banner); missed = why it's gone (a gray banner).
// Its marker goes; people and cars are left to the city (they despawn when far)
function end(O, done, missed) {
  if (G.opp !== O) return;
  dropMark(O.mark); G.opp = null; nextT = rand(180, 300);
  if (!G.mission) G.hud.objective = '';
  if (done) { G.hud.banner = { text: 'OPPORTUNITY COMPLETE', sub: done, col: '#7dff8a', t: 4 }; Snd.sfx('star', 0.7); }
  else if (missed) G.hud.banner = { text: 'OPPORTUNITY MISSED', sub: missed, col: '#9aa0b8', t: 3 };
  if (O.bag && !O.bagged) { const i = G.pickups.indexOf(O.bag); if (i >= 0) { O.bag.m.parent && O.bag.m.parent.remove(O.bag.m); G.pickups.splice(i, 1); } }
  for (const t of O.owned) { t.mission = false; t.noDespawn = false; if (t.noEnter && t.C) t.noEnter = false; }
}
// drop it right away (a job started, you went home, wasted/busted, quit)
export function clearOpp() {
  const O = G.opp; if (!O) return;
  end(O);
  for (const t of O.owned) { if (t === G.player.car) continue; if (t.C) removeCar(t); else removePerson(t); }
}
export function updateOpps(dt) {
  if (!G.save || G.inside) return;
  const O = G.opp;
  if (!O) {
    if (G.mission) return;
    nextT -= dt; if (nextT > 0) return;
    nextT = rand(180, 300);
    spawn(pick(Object.keys(KINDS)));
    return;
  }
  if (G.mission) { clearOpp(); return; }
  if (!O.engaged) {
    if (near(O.x, O.z, 30)) O.engaged = true;
    else { O.life -= dt; if (O.life <= 0) { clearOpp(); G.hud.banner = { text: 'OPPORTUNITY MISSED', sub: 'YOU DIDN\'T MAKE IT IN TIME', col: '#9aa0b8', t: 3 }; return; } }
  } else if (!near(O.x, O.z, 220)) { end(O, null, 'YOU LEFT IT BEHIND'); return; }
  if (O.K.update) O.K.update(O, dt);
  if (G.opp === O && !G.mission) {
    const left = O.engaged ? '' : ' · GONE IN ' + Math.floor(O.life / 60) + ':' + String(Math.floor(O.life % 60)).padStart(2, '0');
    G.hud.objective = 'OPPORTUNITY: ' + O.K.obj(O) + left;
  }
}
function spawn(kind) {
  const N = { kind, K: KINDS[kind], owned: [], life: 90, engaged: false };
  if (!N.K.setup(N)) { for (const t of N.owned) { if (t.C) removeCar(t); else removePerson(t); } return null; }
  G.opp = N; N.mark = addMark(N.x, N.z, OPP_COL);
  toast('OPPORTUNITY: ' + N.msg, '#3ae0ff'); Snd.sfx('star', 0.5);
  return N;
}
export function oppActions() { const O = G.opp; return O && O.K.actions ? O.K.actions(O) : []; }
export function oppEnterCar(c) { const O = G.opp; if (O && O.K.onEnterCar) O.K.onEnterCar(O, c); }
// test hook: start one now
if (typeof window !== 'undefined') window.__OPP = { start: kind => { clearOpp(); const N = spawn(kind || pick(Object.keys(KINDS))); return N && N.kind; } };
void WEAPONS;
