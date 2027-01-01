// Street opportunities: short missions that pop up around the city every few minutes when you're not on a job.
// A toast + a cyan map marker; it goes away after 90s if you don't get within 30 units. Each one has a goal that stays
// in the objective bar until it's done, then a big OPPORTUNITY COMPLETE with the payout in the middle of the screen.
// If you have stars at the end, you lose them first (going home counts; the banner shows when you come back out).
// Five kinds: keys in it (deliver to [CHOP] +50%), high roller, ATM refill, deal gone bad, dropped package.
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$ } from './state.js';
import { NAMES, HOOD_NAME, hoodAt, WEAPONS, DRUG_KEYS, PRODUCT } from './config.js';
import { drugOpen } from './economy.js';
import { Snd } from './audio.js';
import { addPerson, addCar, removePerson, removeCar, setHeat, toast, randomLook, GANG_LOOK, dropCash, lis, fire } from './world.js';
import { addMark, moveMark, dropMark } from './jobs.js';
import { chopPrice, chopSpot, exitCar } from './play.js';
import { heatLevel } from './world.js';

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

// after the main thing is done: lose any heat (or go home), then it's complete
function finish(O, msg) { O.doneMsg = msg; O.stage = 'heat'; O.after = true; dropMark(O.mark); O.mark = null; }
const copNear = (x, z, r) => G.peds.some(p => p.kind === 'cop' && !p.dead && dist2(p.x, p.z, x, z) < r * r) || G.cars.some(c => c.cop && !c.dead && dist2(c.x, c.z, x, z) < r * r);
const pickedUp = b => !G.pickups.includes(b);

const KINDS = {
  // KEYS IN IT: [CHOP] wants this car. Take it, the owner (and from Lv 8 his buddy) come out shooting (1 star if a cop's
  // within ~40). Deliver it to [CHOP] with no stars: car value +50%. Wreck it or keep it = missed.
  keys: { setup(O) {
    const P = O.P = placeAway(['store', 'diner', 'pizza', 'taco', 'laundromat', 'pharmacy']); if (!P) return false;
    const c = curb(P, 4);
    O.car = own(O, addCar(G.save.level >= 10 ? 'muscle' : pick(['sedan', 'muscle', 'pickup']), c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true }));
    O.x = c.x; O.z = c.z; O.stage = 0; O.msg = NAMES.chop + ' WANTS A CAR THAT\'S LEFT RUNNING IN ' + HOOD_NAME[hoodAt(c.x, c.z)];
    return true;
  }, obj: O => O.stage === 0 ? NAMES.chop + ' WANTS THE CAR LEFT RUNNING. TAKE IT' : G.player.car === O.car ? (heatLevel() ? 'LOSE THE HEAT, THEN ' : '') + 'BRING IT TO ' + NAMES.chop + '\'S SHOP (+50%)' : 'GET BACK IN ' + NAMES.chop + '\'S CAR',
  onEnterCar(O, c) {
    if (c !== O.car) return;
    const sp = chopSpot(); dropMark(O.mark); O.mark = addMark(sp.x, sp.z, OPP_COL); O.engaged = true;
    if (O.stage !== 0) return;
    O.stage = 1;
    const P = O.P;
    for (let i = 0; i < (G.save.level >= 8 ? 2 : 1); i++) { const g = own(O, addPerson('gang', P.x + (i ? 1.5 : 0), P.z, randomLook(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(30, 90) })); g.enemy = true; g.aggro = true; }
    toast(pick(['"HEY! THAT\'S MY CAR!"', '"GET OUT OF MY CAR!"']) + ' THE OWNER\'S SHOOTING', '#ff6a6a'); Snd.sfx('scream', 0.6);
    if (copNear(P.x, P.z, 40)) { setHeat(Math.max(G.heat, 1)); toast('A COP HEARD THE SHOTS', '#ff6a6a'); }
  },
  actions(O) {
    const c = O.car, sp = chopSpot();
    if (O.stage !== 1 || G.player.car !== c || dist2(c.x, c.z, sp.x, sp.z) > 49) return [];
    if (heatLevel() >= 1) return [{ label: NAMES.chop + ': "NOT WITH COPS ON YOU."', pri: 6, fn: () => Snd.sfx('deny') }];
    const amt = Math.round(chopPrice(c) * 1.5 / 10) * 10;
    return [{ label: 'DELIVER IT TO ' + NAMES.chop + ' (' + fmt$(amt) + ')', pri: 6, fn: () => {
      exitCar(true); removeCar(c); G.save.cash += amt; Snd.sfx('cash');
      end(O, fmt$(amt), NAMES.chop + ' PAID 50% EXTRA FOR THAT ONE');
    } }];
  },
  update(O) {
    if (O.car.dead || O.car.burning > 0) { end(O, null, null, 'THE CAR GOT WRECKED'); return; }
    if (!G.cars.includes(O.car)) { end(O, null, null, 'YOU KEPT IT. ' + NAMES.chop + ' WANTED IT DELIVERED'); return; }
    if (O.stage === 1 && G.player.car !== O.car) moveMark(O.mark, O.car.x, O.car.z); else if (O.stage === 1) { const sp = chopSpot(); moveMark(O.mark, sp.x, sp.z); }
  }, track: O => O.stage === 1 },

  // HIGH ROLLER: mug the drunk high roller before he catches a cab (2 min). Kill him and you pick his cash up off the ground.
  roller: { setup(O) {
    const P = CITY.places[pick(['nightclub', 'golf'])] || placeAway(); if (!P) return false;
    const look = Object.assign(randomLook(), { top: 'leather', neck: 'chain', hat: null });
    O.p = own(O, addPerson('ped', P.x, P.z, look, { mission: true, noDespawn: true, cash: money(600, 1500) }));
    O.p.walkSpd = 0.9; O.p.noOffer = true; O.cash0 = O.p.cash; O.x = P.x; O.z = P.z; O.cab = 120; O.stage = 0;
    O.msg = 'A DRUNK HIGH ROLLER JUST LEFT THE ' + (P.name === 'golf' ? 'GOLF CLUB' : 'NIGHTCLUB') + '. HIS POCKETS ARE FULL';
    return true;
  }, obj: O => O.stage === 'grab' ? 'GRAB HIS CASH OFF THE GROUND' : 'MUG THE DRUNK HIGH ROLLER (LEATHER JACKET, GOLD CHAIN) · CAB IN ' + Math.ceil(O.cab) + 'S',
  update(O, dt) {
    const p = O.p;
    if (O.stage === 0) {
      moveMark(O.mark, p.x, p.z); O.x = p.x; O.z = p.z;
      if (Math.random() < dt * 0.6) p.a += rand(-0.8, 0.8);   // stumbling
      O.cab -= dt;
      if (p.cash === 0) { finish(O, fmt$(O.cash0)); return; }
      if (p.dead) { O.stage = 'grab'; O.bodyX = p.x; O.bodyZ = p.z; O.c0 = G.save.cash; return; }
      if (O.cab <= 0) { end(O, null, null, 'HE GOT IN A CAB'); removePerson(p); }
      return;
    }
    if (O.stage === 'grab') {
      const left = G.pickups.some(k => dist2(k.x, k.z, O.bodyX, O.bodyZ) < 9 && k.amt > 0);
      if (!left) finish(O, fmt$(Math.max(O.cash0, G.save.cash - O.c0)));
    }
  } },

  // ATM REFILL: rob the ATM guard (gun out, or take him down). Grab the bag, lose the 2 stars.
  atm: { setup(O) {
    const P = placeAway(['store']); if (!P) return false;
    const a = P.a || 0, gx = P.x + Math.cos(a) * 2.2, gz = P.z - Math.sin(a) * 2.2, c = curb(P, -3);
    own(O, addCar('van', c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true, color: '#e8e8e8' })).noEnter = true;
    O.g = own(O, addPerson('npc', gx, gz, SECURITY(), { state: 'stand', home: [gx, gz], mission: true, noDespawn: true, weapon: 'pistol' }));
    O.g.faceP = true; O.g.noFlee = true;
    O.x = gx; O.z = gz; O.amt = money(1500, 3000); O.stage = 0; O.msg = 'AN ATM IS BEING REFILLED OUTSIDE A STORE IN ' + HOOD_NAME[hoodAt(gx, gz)];
    return true;
  }, obj: O => O.robbed ? 'GRAB THE CASH BAG' : 'ROB THE ATM GUARD (GUN OUT)',
  actions(O) {
    const g = O.g, pl = G.player;
    if (O.robbed || g.dead || pl.car || dist(pl.x, pl.z, g.x, g.z) > 3) return [];
    if (['fists', 'bottle'].includes(pl.weapon)) return [{ label: 'YOU NEED A GUN OUT', pri: 6, fn: () => Snd.sfx('deny') }];
    return [{ label: 'STICK UP THE ATM GUARD', pri: 6, fn: () => { O.robbed = true; g.state = 'handsup'; g.t2 = 2.2; g.noFlee = false; g.home = null; Snd.sfx('scream', 0.6); drop(O); } }];
  }, update(O) {
    if (O.stage !== 0) return;
    if (!O.robbed && O.g.dead) { O.robbed = true; drop(O); }
    if (O.bagged) finish(O, fmt$(O.amt));
  } },

  // DEAL GONE BAD: two crews shooting it out over a bag of product. Grab it, then get clear of whoever's left.
  deal: { setup(O) {
    const S = sidewalkAway((x, z) => ['flats', 'docks'].includes(hoodAt(x, z))) || sidewalkAway(); if (!S) return false;
    O.x = S.x; O.z = S.z; O.a = []; O.b = []; O.stage = 0;
    const blue = () => Object.assign(GANG_LOOK(), { gang: '#2a8ad8' }), red = () => Object.assign(GANG_LOOK(), { gang: '#d42a2a' });
    for (let i = 0; i < 2; i++) {
      // the two crews face off along the sidewalk, 7 units each side of the bag
      const ox = -S.dz * (i - 0.5) * 2, oz = S.dx * (i - 0.5) * 2;
      O.a.push(own(O, addPerson('gang', S.x - S.dx * 7 + ox, S.z - S.dz * 7 + oz, blue(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })));
      O.b.push(own(O, addPerson('gang', S.x + S.dx * 7 + ox, S.z + S.dz * 7 + oz, red(), { mission: true, noDespawn: true, weapon: i ? 'smg' : 'pistol', cash: irand(40, 120) })));
    }
    for (const g of O.a.concat(O.b)) { g.enemy = true; g.home = null; g.hp *= 0.6; }
    const n = irand(4, 8);
    O.bag = dropCash(S.x, S.z, 0, { env: true, label: 'GOT THE PRODUCT (' + n + ')', onPick: () => { const ks = DRUG_KEYS.filter(drugOpen), k = ks[Math.floor(Math.random() * ks.length)]; G.save.product[k] += n; O.got = '+' + n + ' ' + PRODUCT[k].name; O.bagged = true; } });
    O.msg = 'A DEAL WENT BAD IN ' + HOOD_NAME[hoodAt(S.x, S.z)] + '. THERE\'S A BAG OF PRODUCT ON THE GROUND';
    O.t = 0;
    return true;
  }, obj: O => O.stage === 'clear' ? 'GET CLEAR OF THE CREWS (TAKE THEM OUT OR GET AWAY)' : O.a.concat(O.b).some(g => g.mad && !g.dead) ? 'THEY SAW YOU. GRAB THE BAG' : 'STEAL THE BAG OF PRODUCT WHILE THE CREWS FIGHT OVER IT',
  update(O, dt) {
    O.t += dt;
    const all = O.a.concat(O.b);
    if (O.stage === 0) {
      // the two sides trade shots until one side is down (or you walk in: then they all turn on you)
      const close = near(O.x, O.z, 18);
      for (const g of all) if (!g.dead && g.aggro && !close && !g.mad) { g.aggro = false; g.state = null; }
      if (close) for (const g of all) g.mad = true;
      const A = O.a.filter(g => !g.dead && !g.aggro), B = O.b.filter(g => !g.dead && !g.aggro);
      if (A.length && O.b.some(g => !g.dead) && Math.random() < dt * 1.4) shoot(pick(A), pick(O.b.filter(g => !g.dead)));
      if (B.length && O.a.some(g => !g.dead) && Math.random() < dt * 1.4) shoot(pick(B), pick(O.a.filter(g => !g.dead)));
      if (O.bagged) { O.stage = 'clear'; for (const g of all) if (!g.dead) { g.mad = true; g.aggro = true; } }
      else if (O.t > 150) end(O, null, null, 'SOMEBODY ELSE GOT THE BAG');
      return;
    }
    if (O.stage === 'clear') {
      const left = all.filter(g => !g.dead), [px, pz] = lis();
      if (!left.length || left.every(g => dist(g.x, g.z, px, pz) > 70)) finish(O, O.got);
    }
  } },

  // DROPPED PACKAGE: a courier got clipped by a car. Grab his package before his crew shows up, then deal with them or lose them.
  package: { setup(O) {
    const S = sidewalkAway(); if (!S) return false;
    O.x = S.x; O.z = S.z; O.stage = 0;
    O.p = own(O, addPerson('ped', S.x + 1.2, S.z, randomLook(), { mission: true, noDespawn: true }));
    O.p.knock = 20;
    O.amt = money(800, 2000);
    O.bag = dropCash(S.x, S.z + 0.8, 0, { env: true, label: 'GOT THE PACKAGE', onPick: () => {
      G.save.cash += O.amt; O.bagged = true; O.buds = []; O.stage = 'clear';
      Snd.sfx('alarm', 0.3); toast('THERE WAS ' + fmt$(O.amt) + ' IN IT. HIS CREW IS COMING', '#ff6a6a');
      for (let i = 0; i < 2 + (G.save.level >= 8 ? 1 : 0); i++) { const a = rand(0, Math.PI * 2), g = own(O, addPerson('gang', S.x + Math.sin(a) * 26, S.z + Math.cos(a) * 26, GANG_LOOK(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; O.buds.push(g); }
    } });
    O.msg = 'A COURIER GOT CLIPPED BY A CAR IN ' + HOOD_NAME[hoodAt(S.x, S.z)] + '. HIS PACKAGE IS IN THE STREET';
    return true;
  }, obj: O => O.stage === 'clear' ? 'HIS CREW IS COMING: TAKE THEM OUT OR GET AWAY' : 'GRAB THE COURIER\'S PACKAGE BEFORE HIS CREW SHOWS UP',
  update(O) {
    if (O.stage !== 'clear') return;
    const left = O.buds.filter(g => !g.dead), [px, pz] = lis();
    if (!left.length || left.every(g => dist(g.x, g.z, px, pz) > 70)) finish(O, fmt$(O.amt));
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
// done = the payout ('$1,240' or '+6 WEED'), note = a line under it; missed = why it's gone
function end(O, done, note, missed) {
  if (G.opp !== O) return;
  dropMark(O.mark); G.opp = null; nextT = rand(180, 300);
  if (!G.mission) G.hud.objective = '';
  if (done) { G.hud.banner = { text: 'OPPORTUNITY COMPLETE', amt: done, sub: note || '', col: '#7dff8a', t: 4.5, big: true }; Snd.sfx('cash'); Snd.sfx('star', 0.7); }
  else if (missed) G.hud.banner = { text: 'OPPORTUNITY MISSED', sub: missed, col: '#9aa0b8', t: 3.5, big: true };
  if (O.bag && !O.bagged) { const i = G.pickups.indexOf(O.bag); if (i >= 0) { O.bag.m.parent && O.bag.m.parent.remove(O.bag.m); G.pickups.splice(i, 1); } }
  for (const t of O.owned) { t.mission = false; t.noDespawn = false; if (t.noEnter && t.C) t.noEnter = false; }
}
// drop it right away (a job started, wasted/busted, quit to title). Going home does NOT drop it
export function clearOpp() {
  const O = G.opp; if (!O) return;
  end(O);
  for (const t of O.owned) { if (t === G.player.car) continue; if (t.C) removeCar(t); else removePerson(t); }
}
export function updateOpps(dt) {
  if (!G.save || G.inside) return;
  const O = G.opp;
  if (!O) {
    if (G.mission || G.route) return;
    nextT -= dt; if (nextT > 0) return;
    nextT = rand(180, 300);
    spawn(pick(Object.keys(KINDS)));
    return;
  }
  if (G.mission) { clearOpp(); return; }
  if (O.stage === 'heat') {
    // the main part is done: lose the heat (shaking the cops or going home both work)
    if (heatLevel() === 0) end(O, O.doneMsg);
    else if (!G.mission) G.hud.objective = 'OPPORTUNITY: LOSE THE HEAT (OR GO HOME) TO FINISH';
    return;
  }
  if (!O.engaged) {
    if (near(O.x, O.z, 30)) O.engaged = true;
    else { O.life -= dt; if (O.life <= 0) { clearOpp(); G.hud.banner = { text: 'OPPORTUNITY MISSED', sub: 'YOU DIDN\'T MAKE IT IN TIME', col: '#9aa0b8', t: 3.5, big: true }; return; } }
  } else if (!(O.K.track && O.K.track(O)) && !O.stage && !near(O.x, O.z, 220)) { end(O, null, null, 'YOU LEFT IT BEHIND'); return; }
  if (O.K.update) O.K.update(O, dt);
  if (G.opp === O && O.stage === 'heat') { if (heatLevel() === 0) { end(O, O.doneMsg); return; } G.hud.objective = 'OPPORTUNITY: LOSE THE HEAT (OR GO HOME) TO FINISH'; return; }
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
