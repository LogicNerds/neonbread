// Street opportunities: short missions that pop up around the city every few minutes when you're not on a job.
// A toast + a cyan map marker; it goes away after 90s if you don't get within 30 units. Each one has a goal that stays
// in the objective bar until it's done, then a big OPPORTUNITY COMPLETE with the payout in the middle of the screen.
// If you have stars at the end, you lose them first (going home counts; the banner shows when you come back out).
// Twelve kinds: nobody's home (houses.js), shoplifter and shopping bags (mall.js), keys in it (deliver to [CHOP] +50%), high roller, ATM refill, deal gone bad, dropped package, robbery in
// progress, need a ride, pull up, porch pirate. They come up in random order and none repeats until you've seen them all.
import { CITY } from './city.js';
import { G, dist, dist2, irand, rand, pick, fmt$, lsGet, lsSet } from './state.js';
import { BUSINESSES, NAMES, HOOD_NAME, hoodAt, DRUG_KEYS, PRODUCT, isGun, NBX, NBZ, roadX, roadZ, isCorner, hopsTo, nearestCorner } from './config.js';
import { drugOpen, pay } from './economy.js';
import { Snd } from './audio.js';
import { addPerson, addCar, removePerson, removeCar, setHeat, toast, randomLook, GANG_LOOK, dropCash, lis, fire, goScript, driveTraffic } from './world.js';
import { addMark, moveMark, dropMark } from './jobs.js';
import { chopPrice, chopSpot, exitCar } from './play.js';
import { heatLevel } from './world.js';
import { nobody } from './houses.js';
import { shoplifter, shopbags } from './mall.js';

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
    O.msg = 'A DRUNK HIGH ROLLER JUST LEFT ' + (P.name === 'golf' ? BUSINESSES.golf.name : 'THE NIGHTCLUB') + '. HIS POCKETS ARE FULL';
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
    if (!isGun(pl.weapon)) return [{ label: 'YOU NEED A GUN OUT', pri: 6, fn: () => Snd.sfx('deny') }];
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

  // ROBBERY IN PROGRESS: somebody else is sticking up a store. He comes out running when you get close: take his bag.
  robbery: { setup(O) {
    const P = O.P = placeAway(['store']); if (!P) return false;
    O.x = P.x; O.z = P.z; O.stage = 0; O.amt = money(900, 2000); O.wait = 3;
    O.msg = 'SOMEBODY ELSE IS STICKING UP THE DAY N NITE IN ' + HOOD_NAME[hoodAt(P.x, P.z)];
    return true;
  }, obj: O => O.stage === 0 ? 'GET TO THE STORE BEFORE THE ROBBER COMES OUT' : O.stage === 'run' ? 'CATCH THE ROBBER: KNOCK HIM DOWN OR TAKE HIM OUT' : 'GRAB HIS BAG',
  update(O, dt) {
    if (O.stage === 0) {
      if (!near(O.x, O.z, 34)) return;
      O.wait -= dt; if (O.wait > 0) return;
      const p = O.p = own(O, addPerson('ped', O.P.x, O.P.z, Object.assign(randomLook(), { top: 'hoodie', shirt: '#1a1a1e', hat: 'beanie', capCol: '#111', face: 'shades' }), { mission: true, noDespawn: true, cash: 0 }));
      p.noOffer = true; O.stage = 'run'; Snd.sfx('scream', 0.6); toast('"OUT OF MY WAY!" HE\'S GOT THE REGISTER IN THAT BAG', '#ff6a6a');
      return;
    }
    const p = O.p;
    if (O.stage === 'run') {
      const [px, pz] = lis();
      moveMark(O.mark, p.x, p.z); O.x = p.x; O.z = p.z;
      if (p.dead || p.knock > 0) {
        O.stage = 'bag'; moveMark(O.mark, p.x, p.z);
        O.bag = dropCash(p.x + 0.7, p.z, 0, { env: true, label: 'GOT HIS BAG', onPick: () => { G.save.cash += O.amt; O.bagged = true; setHeat(Math.max(G.heat, 1)); toast('THE CLERK THINKS IT WAS YOU', '#ff6a6a'); } });
        return;
      }
      if (dist(p.x, p.z, px, pz) > 110) { end(O, null, null, 'HE GOT AWAY WITH IT'); return; }
      p.state = 'flee'; p.flee = 3; p.fx = px; p.fz = pz;
      return;
    }
    if (O.bagged) finish(O, fmt$(O.amt));
  }, track: O => O.stage !== 0 },

  // NEED A RIDE: a guy on the run flags you down. Pick him up in a car, lose the cops, drop him across town.
  ride: { setup(O) {
    const S = sidewalkAway(); if (!S) return false;
    O.x = S.x; O.z = S.z; O.stage = 0; O.amt = money(900, 1800);
    O.p = own(O, addPerson('npc', S.x, S.z, Object.assign(randomLook(), { top: 'track' }), { state: 'stand', home: [S.x, S.z], mission: true, noDespawn: true }));
    O.p.faceP = true; O.p.noFlee = true;
    O.msg = 'A GUY ON THE RUN NEEDS A RIDE OUT OF ' + HOOD_NAME[hoodAt(S.x, S.z)] + '. HE\'S PAYING';
    return true;
  }, obj: O => { const pl = G.player; return O.stage === 0 ? (pl.car ? 'PULL UP AND LET HIM IN' : 'GET A CAR AND PICK HIM UP') : pl.car !== O.car ? 'GO BACK TO THE CAR (MARKED). HE\'S WAITING IN IT' : heatLevel() ? 'LOSE THE COPS. HE\'S NOT GETTING OUT WITH THEM BEHIND YOU' : 'DROP HIM OFF'; },
  update(O) {
    const p = O.p, pl = G.player, c = pl.car;
    if (O.stage === 0) {
      if (p.dead) { end(O, null, null, 'HE\'S DEAD. NO RIDE, NO MONEY'); return; }
      if (c && !c.dead && Math.abs(c.v) < 4 && near(p.x, p.z, 9)) {
        O.stage = 1; O.car = c; c.noDespawn = true; p.car = c; p.m.root.visible = false; Snd.sfx('door'); setHeat(Math.max(G.heat, 2));
        toast('"GO, GO, GO! THEY\'RE RIGHT BEHIND ME!"', '#ffd23a');
        const far = CITY.parking.filter(q => { const d = dist(q.x, q.z, c.x, c.z); return d > 200 && d < 420; });
        O.drop = pick(far.length ? far : CITY.parking); moveMark(O.mark, O.drop.x, O.drop.z); O.x = O.drop.x; O.z = O.drop.z;
      }
      return;
    }
    const k = O.car;
    if (k.dead || k.burning > 0 || !G.cars.includes(k)) { end(O, null, null, 'YOU LOST THE CAR WITH HIM IN IT'); return; }
    if (c !== k) moveMark(O.mark, k.x, k.z); else if (O.mark.x !== O.drop.x || O.mark.z !== O.drop.z) moveMark(O.mark, O.drop.x, O.drop.z);   // out of the car: the marker shows where you left him
    if (c === k && !heatLevel() && Math.abs(k.v) < 4 && dist2(k.x, k.z, O.drop.x, O.drop.z) < 64) {
      letOut(O); G.save.cash += O.amt; end(O, fmt$(O.amt), '"YOU NEVER SAW ME."');
    }
  }, track: O => O.stage === 1, over: letOut },

  // PULL UP: a driver wants to race you to a marker for $500.
  pullup: { setup(O) {
    const P = placeAway(['store', 'diner', 'pizza', 'taco', 'laundromat', 'pharmacy']); if (!P) return false;
    const c = curb(P, 4);
    O.car = own(O, addCar('muscle', c.x, c.z, c.a, { ai: 'parked', mission: true, noDespawn: true, color: pick(['#e8c030', '#7a3ac8', '#e87a1a', '#1a6ae8']), driverLook: randomLook() }));
    O.car.noEnter = true; O.car.driver = 'npc'; O.car.m.head.visible = true;
    O.x = c.x; O.z = c.z; O.stage = 0; O.msg = 'A DRIVER IN ' + HOOD_NAME[hoodAt(c.x, c.z)] + ' WANTS TO RACE SOMEBODY FOR $500';
    return true;
  }, obj: O => O.stage === 0 ? (G.player.car ? 'PULL UP NEXT TO HIM' : 'GET A CAR AND PULL UP NEXT TO HIM') : O.stage === 'count' ? 'GET READY · ' + Math.ceil(O.count) : 'BEAT HIM TO THE MARKER' + (G.player.car ? '' : ' · GET IN A CAR!'),
  actions(O) {
    const pl = G.player; if (O.stage !== 0 || !pl.car || Math.abs(pl.car.v) > 5 || !near(O.car.x, O.car.z, 11)) return [];
    return [{ label: 'RACE HIM FOR $500', pri: 6, fn: () => {
      if (heatLevel()) { toast('"NOT WITH COPS ON YOU, MAN."', '#ffd23a'); Snd.sfx('deny'); return; }
      if (!pay(500)) { toast('YOU NEED $500', '#ff6a6a'); Snd.sfx('deny'); return; }
      // a finish line 5 to 8 blocks away by road
      const H = hopsTo(...nearestCorner(O.car.x, O.car.z)), ok = [];
      for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) if (isCorner(i, j) && H[i + ',' + j] >= 5 && H[i + ',' + j] <= 8) ok.push([roadX(i), roadZ(j)]);
      O.goal = pick(ok); moveMark(O.mark, O.goal[0], O.goal[1]); O.stage = 'count'; O.count = 3; O.paid = true;
      Snd.sfx('click'); toast('FIRST ONE TO THE MARKER', '#ffd23a');
    } }];
  },
  update(O, dt) {
    const c = O.car, pl = G.player;
    if (c.dead || c.burning > 0) { if (O.paid) G.save.cash += 500; end(O, null, null, O.paid ? 'HIS CAR\'S WRECKED. YOU GOT YOUR $500 BACK' : 'HIS CAR\'S WRECKED. NO RACE'); return; }
    if (O.stage === 'count') {
      if (pl.car) pl.car.v = 0;
      const n = Math.ceil(O.count); O.count -= dt; if (Math.ceil(O.count) !== n) Snd.sfx('click');
      if (O.count <= 0) { O.stage = 'race'; toast('GO!', '#7dff8a'); Snd.sfx('star'); c.ai = 'script'; c.script = goScript; c.goal = O.goal; }
      return;
    }
    if (O.stage !== 'race') return;
    const [px, pz] = lis(), me = dist(px, pz, O.goal[0], O.goal[1]), him = dist(c.x, c.z, O.goal[0], O.goal[1]);
    c.goalK = him < me - 60 ? 0.82 : him < me - 20 ? 0.92 : him > me + 50 ? 1.06 : 0.98;   // eases off when he's way ahead, pushes when he's behind
    if (me < 12) { G.save.cash += 1000; end(O, '$500', 'YOU WON. HE PAID UP'); driveTraffic(c); }
    else if (him < 13) { end(O, null, null, 'HE BEAT YOU. YOUR $500 IS GONE'); driveTraffic(c); }
  }, track: O => O.stage !== 0 },

  // PORCH PIRATE: a delivery van leaves packages at three houses. Grab each one before somebody comes to the door.
  porch: { setup(O) {
    const [px, pz] = lis(), blocks = {};
    for (const q of CITY.porches) { const d = dist(q.x, q.z, px, pz); if (d > 40 && d < 420) (blocks[q.block] = blocks[q.block] || []).push(q); }
    const ids = Object.keys(blocks).sort((a, b) => dist(blocks[a][0].x, blocks[a][0].z, px, pz) - dist(blocks[b][0].x, blocks[b][0].z, px, pz)).filter(k => blocks[k].length >= 3).slice(0, 2);
    if (!ids.length) return false;
    O.list = blocks[pick(ids)].slice().sort(() => Math.random() - 0.5).slice(0, 3); O.i = 0; O.got = 0; O.n = 0;
    const q = O.list[0], a = Math.abs(q.sx - q.x) > Math.abs(q.sz - q.z) ? 0 : Math.PI / 2;
    O.van = own(O, addCar('van', q.sx, q.sz, a, { ai: 'script', mission: true, noDespawn: true, color: '#6a4426', driverLook: randomLook() }));
    O.van.noEnter = true; O.van.driver = 'npc'; O.van.m.head.visible = true;
    O.x = q.x; O.z = q.z; O.stage = 0; O.drops = []; O.stop = 2;
    O.msg = 'A DELIVERY VAN IS LEAVING PACKAGES ON PORCHES IN ' + HOOD_NAME[hoodAt(q.x, q.z)];
    return true;
  }, obj: O => { const w = O.drops.filter(d => !d.done), t = w.length ? Math.ceil(Math.min(...w.map(d => d.t))) : 0; return 'STEAL THE PACKAGES OFF THE PORCHES (' + O.n + '/3)' + (O.engaged ? (w.length ? ' · SOMEBODY\'S HOME IN ' + t + 'S' : ' · FOLLOW THE VAN') : ''); },
  update(O, dt) {
    if (!O.engaged) return;   // he waits at the first house until you're around
    const v = O.van, q = O.list[O.i];
    if (q) {
      if (v.dead || v.burning > 0) O.i = 3;
      else if (dist2(v.x, v.z, q.sx, q.sz) < 49) {
        v.goal = null; v.v *= Math.max(0, 1 - dt * 6); O.stop -= dt;   // brake and hold
        if (O.stop <= 0) {
          const D = { q, t: 40, amt: money(250, 600), done: false };
          D.b = dropCash(q.x, q.z, 0, { env: true, label: 'GOT A PACKAGE', onPick: () => {
            D.done = true; O.n++; O.got += D.amt; G.save.cash += D.amt; toast('+' + fmt$(D.amt) + ' IN IT', '#7dff8a');
            if (Math.random() < 0.35) { setHeat(Math.max(G.heat, 1)); toast('"HEY! THIEF!" A NEIGHBOR CALLED IT IN', '#ff6a6a'); }
          } });
          O.drops.push(D); O.i++; O.stop = 2.5;
          if (O.list[O.i]) { v.ai = 'script'; v.script = goScript; v.goal = [O.list[O.i].sx, O.list[O.i].sz]; v.goalK = 0.5; } else driveTraffic(v);
        }
      }
    }
    for (const D of O.drops) {
      if (D.done) continue;
      D.t -= dt; if (D.t > 0) continue;
      D.done = true; lose(D.b);
      own(O, addPerson('ped', D.q.x, D.q.z, randomLook(), { mission: true })); toast('"OH GOOD, MY PACKAGE."', '#c8cce0');
    }
    const w = O.drops.find(d => !d.done);
    if (w) moveMark(O.mark, w.q.x, w.q.z); else moveMark(O.mark, v.x, v.z);
    if (O.i >= 3 && !w) { O.stage = 1; if (O.n) finish(O, fmt$(O.got)); else end(O, null, null, 'THEY ALL GOT THEIR PACKAGES'); }
  }, track: () => true, over: O => { for (const D of O.drops || []) if (!D.done) lose(D.b); if (O.van && O.van.ai === 'script') driveTraffic(O.van); } },
};
// NOBODY'S HOME: an empty house, 45 seconds before the neighbor calls (houses.js)
KINDS.nobody = nobody({ finish, end, money });
// at the mall (mall.js)
KINDS.shoplifter = shoplifter({ finish, end, money }); KINDS.shopbags = shopbags({ finish, end, money });
// the passenger gets out next to the car
function letOut(O) {
  const p = O.p, k = O.car; if (k) k.noDespawn = false; if (!p || !p.car) return;
  p.car = null; p.x = k.x + Math.cos(k.a) * 1.9; p.z = k.z - Math.sin(k.a) * 1.9; p.m.root.visible = true; p.home = null; p.kind = 'ped'; p.state = 'walk'; p.noFlee = false;
}
function lose(b) { const i = G.pickups.indexOf(b); if (i >= 0) { if (b.m.parent) b.m.parent.remove(b.m); G.pickups.splice(i, 1); } }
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
  if (O.K.over) O.K.over(O);
  if (!G.mission) G.hud.objective = '';
  if (done) { G.hud.banner = { text: 'OPPORTUNITY COMPLETE', amt: done, sub: note || '', col: '#7dff8a', t: 4.5, big: true }; Snd.sfx('cash'); Snd.sfx('star', 0.7); }
  else if (missed) G.hud.banner = { text: 'OPPORTUNITY MISSED', sub: missed, col: '#9aa0b8', t: 3.5, big: true };
  if (O.bag && !O.bagged) { const i = G.pickups.indexOf(O.bag); if (i >= 0) { O.bag.m.parent && O.bag.m.parent.remove(O.bag.m); G.pickups.splice(i, 1); } }
  for (const t of O.owned) { t.mission = false; t.noDespawn = false; if (t.noEnter && t.C) t.noEnter = false; }
}
// drop it right away (a job started, wasted/busted, quit to title). Going home does NOT drop it
export function clearOpp() {
  const O = G.opp; if (!O) return;
  if (O.paid) G.save.cash += 500;   // a called-off race gives the bet back
  end(O);
  for (const t of O.owned) { if (t === G.player.car) continue; if (t.C) removeCar(t); else removePerson(t); }
}
export function updateOpps(dt) {
  if (!G.save || (G.inside && !(G.opp && G.inside.opt && G.inside.opt.opp === G.opp))) return;
  const O = G.opp;
  if (!O) {
    if (G.mission || G.route) return;
    nextT -= dt; if (nextT > 0) return;
    nextT = rand(180, 300);
    if (!nextOpp()) nextT = 20;   // nothing could start here: try again soon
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
// the order they come up in: shuffled, and none comes back until every one has been offered. Kept on the device, so
// quitting doesn't start it over. One that can't start where you are right now stays in line for next time
const BAG = 'copsrobbers_opps';
function nextOpp() {
  let b = null; try { b = JSON.parse(lsGet(BAG)); } catch (e) { }
  if (!b || !Array.isArray(b.left)) b = { left: [], seen: [] };
  const all = Object.keys(KINDS); b.seen = (b.seen || []).filter(k => all.includes(k));
  b.left = b.left.filter(k => all.includes(k)); for (const k of all) if (!b.left.includes(k) && !b.seen.includes(k)) b.left.splice(irand(0, b.left.length), 0, k);   // new kinds join in
  if (!b.left.length) {
    const last = b.seen[b.seen.length - 1]; b.seen = [];
    b.left = all.slice(); for (let i = b.left.length - 1; i > 0; i--) { const j = irand(0, i); [b.left[i], b.left[j]] = [b.left[j], b.left[i]]; }
    if (b.left[0] === last) b.left.push(b.left.shift());   // never the same one twice in a row
  }
  const go = () => { for (const k of b.left) { const N = spawn(k); if (N) { b.left = b.left.filter(q => q !== k); b.seen.push(k); lsSet(BAG, JSON.stringify(b)); return N; } } return null; };
  const N = go(); if (N || !b.seen.length) return N;
  // only ones that can't start right now are left (the mall's closed): keep those first in line and start a new round behind them
  const last = b.seen[b.seen.length - 1], rest = b.seen.filter(k => k !== last).sort(() => Math.random() - 0.5); rest.splice(irand(1, Math.max(1, rest.length)), 0, last);
  b.left = b.left.concat(rest); b.seen = []; return go();
}
function spawn(kind) {
  const N = { kind, K: KINDS[kind], owned: [], life: kind === 'porch' ? 150 : 90, engaged: false };
  if (!N.K.setup(N)) { for (const t of N.owned) { if (t.C) removeCar(t); else removePerson(t); } return null; }
  G.opp = N; N.mark = addMark(N.x, N.z, OPP_COL);
  toast('OPPORTUNITY: ' + N.msg, '#3ae0ff'); Snd.sfx('star', 0.5);
  return N;
}
export function oppActions() { const O = G.opp; return O && O.K.actions ? O.K.actions(O) : []; }
export function oppEnterCar(c) { const O = G.opp; if (O && O.K.onEnterCar) O.K.onEnterCar(O, c); }
// test hook: start one now
if (typeof window !== 'undefined') window.__OPP = { next: () => { clearOpp(); const N = nextOpp(); return N && N.kind; }, start: kind => { clearOpp(); const N = spawn(kind || pick(Object.keys(KINDS))); return N && N.kind; } };
