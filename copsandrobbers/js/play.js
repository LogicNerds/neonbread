// The player: on foot and driving, the camera, aiming and shooting, and everything you can
// do with ACTION (get in cars, mug, rob stores, sell product, the safe house, the garage, the chop shop).
import { THREE, R, MB, VS, makePerson, animPerson, setGun, paintCar, disposeGroup, burst } from './gfx.js';
import { tube } from './furniture.js';
import { CITY, pushOut, rayHit, groundY, areaName } from './city.js';
import { hpMax, G, clamp, dist, dist2, angWrap, angTo, rand, irand, pick, fmt$ } from './state.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { mallOpen, WEAPONS, isGun, TOOLS, WEAPON_ORDER, CARS, PRODUCT, T, NAMES, SPOTS, hoodAt, DRUG_KEYS, SETTLE, SETTLE_PAY } from './config.js';
import { ownedHomes, gar, capOf, hasRoom, newRec, stored } from './garage.js';
import { roomActions, enterRoom } from './interior.js';
import { propInFront, hitProp, smashBusy } from './smash.js';
import { homeActions } from './home.js';
import { sellPrice, homePrice, bizEarned, canPay, pay, level, carrying, wantFor, recordSale } from './economy.js';
import { HOMES, BUSINESSES, ROB_BIZ, yourName } from './config.js';
import { routeCorner, routeSale, routeRobbed } from './routes.js';
import { setHeat, fire, silenced, hurtPlayer, hitPerson, crime, heatLevel, scare, toast, ejectDriver, moveCar, addPerson, randomLook, vol, damageCar, onHeatClear, HEAT, lure } from './world.js';

const fwd = a => [Math.sin(a), Math.cos(a)];
const right = a => [-Math.cos(a), Math.sin(a)];

export function makePlayer(x, z, a) {
  const pl = G.player = {
    x, z, a, y: 0, hp: T.playerHp, armor: 0, dead: false, car: null, m: null, weapon: 'fists',
    shootT: 0, punch: 0, sinceShot: 9, hurtT: 0, knock: 0, carHitCd: 0, kbx: 0, kbz: 0, ph: 0, spd: 0, aimT: 0, kind: 'player', target: null, hold: null,
  };
  pl.armor = G.save.armor || 0;
  if (G.save.hp > 0) pl.hp = Math.min(hpMax(), G.save.hp);
  buildPlayerModel();
  pl.weapon = bestWeapon();
  return pl;
}
export function buildPlayerModel() {
  const pl = G.player; if (!pl) return;
  if (pl.m) { R.scene.remove(pl.m.root); disposeGroup(pl.m.root); }
  const c = G.save.char;
  pl.m = makePerson({ gender: c.gender, skin: c.skin, hair: c.hair, hairCol: c.hairCol, shirt: c.shirt, pants: c.pants, top: c.top, hat: c.hat, capCol: c.capCol, face: c.face, neck: c.neck });
  pl.m.tools = {}; for (const k of TOOLS) { const t = pl.m.tools[k] = toolMesh(k); t.visible = false; pl.m.holdR.add(t); t.castShadow = true; }
  R.scene.add(pl.m.root);
  pl.m.root.position.set(pl.x, pl.y, pl.z);
}
// a bat, crowbar or sledgehammer, held at the grip: it runs on from the arm, tipped forward
function toolMesh(k) {
  const b = new MB();
  const T = (y0, y1, r0, r1, c, K = 8) => tube(b, [0, y0, 0], [0, y1, 0], r0, c, K, r1);
  if (k === 'bat') { T(0.13, 0.1, 0.04, 0.042, '#c8945a'); T(0.1, -0.24, 0.026, 0.026, '#2c2c32'); T(-0.24, -0.55, 0.026, 0.046, '#d8a466', 10); T(-0.55, -0.9, 0.046, 0.06, '#e0b074', 12); T(-0.9, -0.95, 0.06, 0.04, '#e0b074', 12); T(-0.6, -0.63, 0.0515, 0.0525, '#a83a2a', 12); }
  if (k === 'crowbar') { T(0.12, -0.8, 0.022, 0.022, '#d0382a', 6); tube(b, [0, -0.8, 0], [0, -0.88, 0.07], 0.022, '#d0382a', 6); tube(b, [0, -0.88, 0.07], [0, -0.83, 0.15], 0.022, '#d0382a', 6); b.round(-0.032, -0.84, 0.13, 0.032, -0.77, 0.17, 0.01, '#d4d8de'); b.round(-0.032, 0.12, -0.05, 0.032, 0.15, 0.03, 0.01, '#d4d8de'); }
  if (k === 'sledge') { T(0.16, -1.1, 0.026, 0.03, '#b88448'); T(0.14, -0.1, 0.031, 0.031, '#2c2c32'); b.round(-0.085, -1.1, -0.17, 0.085, -0.92, 0.17, 0.03, '#565b66'); for (const s of [-1, 1]) tube(b, [0, -1.01, s * 0.14], [0, -1.01, s * 0.22], 0.088, '#a8aeb8', 10, 0.098); }
  const m = new THREE.Mesh(b.geo(), VS); m.position.set(0, -0.6, 0.02); m.rotation.x = k === 'sledge' ? -1.15 : -0.75; return m;
}
export function ownedWeapons() { return WEAPON_ORDER.filter(k => k === 'fists' || (k === 'bottle' ? (G.save.bottles || 0) > 0 : G.save.weapons[k] && G.save.weapons[k].own)); }
function bestWeapon() { const o = ownedWeapons(); for (const k of ['pistol', 'smg', 'shotgun']) if (o.includes(k) && G.save.weapons[k].ammo > 0) return k; return 'fists'; }
export function ammo(k) { return WEAPONS[k].melee ? Infinity : k === 'bottle' ? (G.save.bottles || 0) : (G.save.weapons[k] ? G.save.weapons[k].ammo : 0); }

// ---------------------------------------------------------------- camera
const tmpV = new THREE.Vector3();
export function updateCamera(dt) {
  const pl = G.player, cam = R.camera;
  const lookIn = Math.abs(In.lookDX) + Math.abs(In.lookDY) > 0.0005;
  G.camYaw = angWrap(G.camYaw - In.lookDX);   // drag right = turn right (yaw decreases toward screen-right)
  G.camPitch = clamp(G.camPitch + In.lookDY, -0.25, G.inside ? 0.5 : 0.9);   // indoors: stay under the ceiling
  if (lookIn) G.lookT = 0; else G.lookT += dt;
  let px, pz, py, d;
  if (pl.car) {
    const c = pl.car;
    px = c.x; pz = c.z; py = 1.7; d = 8.6 + clamp(Math.abs(c.v) / 30, 0, 1) * 1.6;
    if (G.lookT > 1.2) {
      const behind = c.v < -1 ? c.a + Math.PI : c.a;
      G.camYaw = angWrap(G.camYaw + angWrap(behind - G.camYaw) * Math.min(1, dt * 2.8));
      G.camPitch += (0.22 - G.camPitch) * Math.min(1, dt * 2);
    }
  } else { px = pl.x; pz = pl.z; py = 1.55 + pl.y; d = G.inside ? G.inside.rm.cam || 3.4 : 5.0; }   // tighter camera indoors
  const cy = Math.cos(G.camPitch), sy = Math.sin(G.camPitch);
  const [fx, fz] = fwd(G.camYaw), [rx, rz] = right(G.camYaw);
  const sh = pl.car ? 0 : 0.55;   // over the shoulder on foot
  let tx = px + rx * sh, tz = pz + rz * sh;
  let cx = tx - fx * d * cy, cz = tz - fz * d * cy, cyy = py + d * sy;
  // don't go through walls
  const t = rayHit(tx, tz, cx, cz, Math.min(cyy, 3));
  if (t < 1) { const k = Math.max(0.15, t - 0.08); cx = tx + (cx - tx) * k; cz = tz + (cz - tz) * k; cyy = py + (cyy - py) * Math.max(k, 0.5); }
  cyy = Math.max(0.5, cyy);
  // shake
  const s = G.shake || 0; G.shake = Math.max(0, s - dt * 1.6);
  cam.position.set(cx + rand(-1, 1) * s * 0.3, cyy + rand(-1, 1) * s * 0.3, cz + rand(-1, 1) * s * 0.3);
  tmpV.set(tx + fx * 4, py + 0.25 - sy * 1.5 + (pl.car ? 0 : 0.1), tz + fz * 4);
  cam.lookAt(tmpV);
}

// ---------------------------------------------------------------- targeting (auto-aim)
function hostile(p) {
  if (p.dead) return false;
  if (p.kind === 'gang' || p.enemy || p.hostile) return true;
  if ((p.kind === 'cop' || p.kind === 'rival') && (heatLevel() >= 1 || p.aggro || p.mission)) return true;
  return false;
}
function findTarget(range, inCar) {
  const pl = G.player;
  const ox = inCar ? pl.car.x : pl.x, oz = inCar ? pl.car.z : pl.z;
  const yaw = G.camYaw;
  const precise = G.dev === 'key';
  let best = null, bs = 1e9;
  for (const p of G.peds) {
    if (p.dead || p.car) continue;
    const d = dist(ox, oz, p.x, p.z); if (d > range || d < 0.3) continue;
    const h = hostile(p);
    const cone = inCar ? (h ? 1.2 : 0) : precise ? (h ? 0.22 : 0.12) : (h ? 0.75 : 0.22);
    if (!cone) continue;
    const da = Math.abs(angWrap(angTo(ox, oz, p.x, p.z) - yaw));
    if (da > cone) continue;
    if (rayHit(ox, oz, p.x, p.z, 1.3) < 0.99) continue;
    const sc = da * 8 + d * 0.06 - (h ? 2 : 0);
    if (sc < bs) { bs = sc; best = p; }
  }
  return best;
}

// ---------------------------------------------------------------- interactions
// Each returns { label, fn, hold:seconds? }. Missions can add their own (G.mission.actions()).
function interactions() {
  const pl = G.player, out = [];
  if (G.mission && G.mission.actions) for (const a of G.mission.actions()) if (a) out.push(a);
  if (G.oppActions) for (const a of G.oppActions()) if (a) out.push(a);
  if (G.inside) return out.concat(G.inside.home ? homeActions() : roomActions());
  if (pl.car) {
    out.push({ label: 'GET OUT', fn: exitCar, pri: -1 });
    const c = pl.car;
    // the curb in front of any home you own is its garage
    for (const id of ownedHomes()) {
      const gs = garageSpot(id);
      if (dist2(c.x, c.z, gs.x, gs.z) < 30 && !c.cop && !c.mission && !G.mission) out.push({ label: 'STORE IT IN THE ' + HOMES[id].name + ' GARAGE (' + gar(id).length + '/' + capOf(id) + ')', fn: () => storeCar(id) });
    }
    const ch = chopSpot();
    if (dist2(c.x, c.z, ch.x, ch.z) < 36 && !c.owned && !c.cop && !(G.mission && G.mission.usesChop) && !(G.opp && G.opp.car === c) && !(G.mission && G.mission.car === c)) out.push({ label: 'SELL IT TO ' + NAMES.chop + ' (' + fmt$(chopPrice(c)) + ')', fn: sellToChop });
    // your auto body shop: drive up for a free respray that drops 2 stars
    const ab = CITY.places.autobody;
    if (ab && G.save.biz.autobody && heatLevel() >= 1 && dist2(c.x, c.z, ab.x, ab.z) < 64) out.push({ label: G.t < (G.resprayT || 0) ? 'RESPRAY READY IN ' + Math.ceil(G.resprayT - G.t) + 'S' : 'RESPRAY IT (DROPS 2 STARS)', pri: 4, fn: respray });
    return out;
  }
  // nearest car
  let car = null, cd = 1e9;
  for (const c of G.cars) { if (c.dead || c.burning > 0) continue; const d = dist(pl.x, pl.z, c.x, c.z); if (d < c.C.len / 2 + 1.3 && d < cd) { cd = d; car = c; } }
  if (car && !car.noEnter) out.push({ label: car.driver === 'npc' ? 'CARJACK' : 'GET IN', fn: () => enterCar(car), pri: 1 });
  // people
  for (const p of G.peds) {
    if (p.dead || p.car || p.knock > 0) continue;
    const d = dist(pl.x, pl.z, p.x, p.z); if (d > 2.2) continue;
    if (p.kind === 'buyer' && carrying()) {
      const d = dealFor(p);
      if (d.k) out.push({ label: 'SELL ' + PRODUCT[d.k].one + ' (' + fmt$(d.price) + ')' + (d.settle ? ': WANTS ' + PRODUCT[p.want].name + ', TAKES IT' : ''), fn: () => sellTo(p), pri: 2 });
      else out.push({ label: 'HE WANTS ' + PRODUCT[d.want].name + '. YOU HAVE NONE', fn: () => { Snd.sfx('deny'); toast('"YOU GOT ' + PRODUCT[d.want].name + ' OR NOT?"', '#ffd23a'); }, pri: 2 });
    }
    else if (p.kind === 'ped' && p.state !== 'handsup' && p.state !== 'flee') {
      // anyone might buy: offer first; if they say no you can mug them or walk away
      if (carrying() && !p.asked && !p.noOffer) { const o = offerFor(p); out.push({ label: 'OFFER ' + PRODUCT[o.k].name + ' (' + fmt$(o.price) + ')', fn: () => offer(p), pri: 0.5 }); }
      else out.push({ label: p.asked === 'no' ? 'MUG THEM (OR WALK AWAY)' : 'MUG', fn: () => mug(p), pri: 0 });
    }
  }
  // homes: yours (enter / move in) or for sale
  for (const id in HOMES) {
    const P = homePlace(id); if (!P || dist2(pl.x, pl.z, P.x, P.z) > 7) continue;
    const s = G.save, H = HOMES[id];
    if (s.home === id || s.homes[id] != null) out.push({ label: 'GO INSIDE', fn: () => enterSafe(id), pri: 3 });
    else out.push({ label: H.name + ' FOR SALE ' + fmt$(homePrice(id)) + (level() < H.lvl ? ' (LEVEL ' + H.lvl + ')' : ''), fn: () => { if (G.onBuyHome) G.onBuyHome(id); }, pri: 3 });
  }
  // businesses: collect in person, or buy
  for (const id in BUSINESSES) {
    const P = CITY.places[id]; if (!P || BUSINESSES[id].mall || dist2(pl.x, pl.z, P.x, P.z) > 7) continue;
    const b = G.save.biz[id], B = BUSINESSES[id];
    if (b) {
      if (b.raidUntil > Date.now()) out.push({ label: B.name + ': CLOSED AFTER A RAID', fn: () => Snd.sfx('deny'), pri: 3 });
      else out.push({ label: 'COLLECT FROM ' + yourName(B.name) + ' (' + fmt$(bizEarned(id)) + ')', fn: () => { if (G.onCollect) G.onCollect(id); }, pri: 3 });
    }
  }
  // everything you don't own can be robbed: corner stores, the pharmacy (daytime), businesses
  for (const t of robTargets()) {
    const P = t.place; if (dist2(pl.x, pl.z, P.x, P.z) > 9) continue;
    if (t.closed) out.push({ label: t.closed, fn: () => Snd.sfx('deny'), pri: 1 });
    else out.push({ label: 'GO INSIDE' + (t.biz ? ' (FOR SALE ' + fmt$(BUSINESSES[t.biz].price) + ')' : ''), fn: () => enterPlace(t), pri: 2 });
  }
  // ATMs on the street
  for (const A of CITY.atms) if (dist2(pl.x, pl.z, A.x, A.z) < 1.7) out.push(...G.atmUse(A));
  // the mall: always open, unless you just trashed it
  const ML = CITY.places.mall;
  if (ML && dist2(pl.x, pl.z, ML.x, ML.z) < 12 && G.enterMall) out.push(!mallOpen(G.save.clock || 8) ? { label: 'THE MALL OPENS AT 10 AM', pri: 1, fn: () => Snd.sfx('deny') } : ML.cool > G.t ? { label: 'CLOSED. COME BACK LATER', pri: 1, fn: () => Snd.sfx('deny') } : { label: 'GO INSIDE THE MALL', pri: 2, fn: () => G.enterMall() });
  // the hospital: walk in and pay to get patched up. Not with heat on you.
  const H = CITY.places.hospital;
  if (H && dist2(pl.x, pl.z, H.x, H.z) < 9) out.push({ label: 'GO INSIDE', pri: 2, fn: () => {
    if (heatLevel() >= 1) { toast('"WE DON\'T TREAT PEOPLE WITH THE COPS ON THEM."', '#ff6a6a'); Snd.sfx('deny'); return; }
    enterRoom('hospital', H, { guards: 0 });
  } });
  // the gun fence
  const F = G.fence;
  if (F && !F.dead && !F.car && F.kind === 'npc' && dist(pl.x, pl.z, F.x, F.z) < 2.4) out.push({ label: 'SELL GUNS TO THE FENCE', fn: () => { if (heatLevel() >= 1) { toast('FENCE: "NOT WITH THE HEAT ON YOU."', '#ff6a6a'); Snd.sfx('deny'); return; } if (G.onFence) G.onFence(); }, pri: 3 });
  return out;
}
// robbable places, with why they're shut (or null) and what's inside
export function robTargets() {
  const out = [];
  for (const s of CITY.stores) {
    if (G.mission && G.mission.store === s) continue;
    out.push({ place: s, kind: 'store', guards: s.hood === 'down' ? 1 : 0, closed: s.cool > G.t ? 'CLOSED. COME BACK LATER' : null });
  }
  const ph = CITY.places.pharmacy;
  if (ph && !(G.mission && G.mission.id === 'pharmacy')) out.push({ place: ph, kind: 'pharmacy', guards: 1, closed: ph.cool > G.t ? 'CLOSED. COME BACK LATER' : G.night ? 'CLOSED FOR THE NIGHT' : null });
  // the bank: you can always stick up the tellers. The vault is only for THE BANK JOB.
  const bk = CITY.places.bank;
  if (bk && !(G.mission && G.mission.id === 'bank')) out.push({ place: bk, kind: 'bank', guards: 2, closed: bk.cool > G.t ? 'CLOSED. COME BACK LATER' : null });
  for (const id in BUSINESSES) {
    const P = CITY.places[id]; if (!P || BUSINESSES[id].mall || G.save.biz[id]) continue;
    out.push({ place: P, kind: id, biz: id, guards: BUSINESSES[id].guards || 0, closed: P.cool > G.t ? 'CLOSED. COME BACK LATER' : null });
  }
  // businesses nobody sells: rob them any time
  for (const id in ROB_BIZ) {
    const P = CITY.places[id]; if (!P) continue;
    out.push({ place: P, kind: id, guards: ROB_BIZ[id].guards || 0, closed: P.cool > G.t ? 'CLOSED. COME BACK LATER' : null });
  }
  return out;
}
export const homePlace = id => CITY.places[id === 'crashpad' ? 'safehouse' : id];
// the curb in front of your home: 4 units into the road, 9 along the front
export function garageSpot(id = G.save.home) {
  const P = homePlace(id), nx = Math.sin(P.a), nz = Math.cos(P.a), tx = Math.cos(P.a), tz = -Math.sin(P.a);
  return { x: P.x + nx * 4.5 + tx * 9, z: P.z + nz * 4.5 + tz * 9, a: Math.atan2(tx, tz) };
}
export function chopSpot() { const c = CITY.places.chop; return { x: c.x, z: c.z - 4 }; }
export function chopPrice(c) { return Math.max(50, Math.round((CARS[c.type].sell || 200) * (0.4 + 0.6 * c.hp / c.hpMax) / 10) * 10); }

export function enterCar(c) {
  const pl = G.player;
  if (pl.knock > 0) { pl.knock = 0; pl.m.body.rotation.x = 0; pl.m.body.position.y = 0; }
  if (c.driver === 'npc') {
    ejectDriver(c, true);
    if (!c.mission) crime(c.cop ? 'hitCop' : 'carjack', c.x, c.z);
  }
  c.driver = 'player'; c.ai = 'none'; c.m.head.visible = false;
  if (c.spot) { c.spot.car = null; c.spot.cool = G.t + 120; c.spot = null; }
  pl.car = c; pl.m.root.visible = false; Snd.sfx('door');
  if (c.cop && !c.mission) toast('A COP CAR? BOLD.', '#ffd23a');
  G.lookT = 9;
  if (G.mission && G.mission.onEnterCar) G.mission.onEnterCar(c);
  if (G.oppEnterCar) G.oppEnterCar(c);
}
export function exitCar(force) {
  const pl = G.player, c = pl.car; if (!c) return;
  if (!force && Math.abs(c.v) > 6) { toast('SLOW DOWN FIRST', '#ffd23a'); return; }
  const [rx, rz] = right(c.a);
  // right() is the passenger side; the driver gets out on the left
  let r = pushOut(c.x - rx * (c.C.wid / 2 + 0.8), c.z - rz * (c.C.wid / 2 + 0.8), 0.35);
  if (dist2(r.x, r.z, c.x, c.z) < 1) r = pushOut(c.x + rx * (c.C.wid / 2 + 0.8), c.z + rz * (c.C.wid / 2 + 0.8), 0.35);
  pl.x = r.x; pl.z = r.z; pl.a = c.a;
  c.driver = null; c.ai = 'none'; c.v *= 0.3;
  pl.car = null; pl.m.root.visible = true; Snd.sfx('door');
  Snd.setEngine(false);
  if (G.mission && G.mission.onExitCar) G.mission.onExitCar(c);
}
function mug(p) {
  const pl = G.player, armed = isGun(pl.weapon) || TOOLS.includes(pl.weapon);
  if (!armed && Math.random() < 0.4) { scare(p, pl.x, pl.z); toast('THEY RAN', '#ffd23a'); crime('mug', p.x, p.z); return; }
  p.state = 'handsup'; p.t2 = 1.3; p.a = angTo(p.x, p.z, pl.x, pl.z);
  crime('mug', p.x, p.z);
  Snd.sfx('scream', 0.6);
  setTimeout(() => {
    if (p.dead) return;
    const amt = Math.max(5, p.cash || irand(10, 60)); p.cash = 0;
    G.save.cash += amt; toast('MUGGED +' + fmt$(amt), '#7dff8a'); Snd.sfx('cash'); G.stats.mugs = (G.stats.mugs || 0) + 1;
  }, 900);
}
// what a corner buyer takes from you: the drug he wants, or (if he's the settling kind) your best other one for less
function dealFor(p) {
  const pr = G.save.product, hood = p.hood || hoodAt(p.x, p.z), mul = p.priceMul || 1;
  if (!p.want) { p.want = wantFor(hood); p.settles = Math.random() < SETTLE; }
  if (pr[p.want] > 0) return { k: p.want, price: Math.round(sellPrice(p.want, hood) * mul) };
  if (p.settles) {
    const k = DRUG_KEYS.filter(k => pr[k] > 0).sort((a, b) => sellPrice(b, hood) - sellPrice(a, hood))[0];
    if (k) return { k, price: Math.round(sellPrice(k, hood) * SETTLE_PAY * mul), settle: true };
  }
  return { want: p.want };
}
function sellTo(p) {
  const d = dealFor(p), k = d.k; if (!k) return;
  if (G.save.cred < 25) { toast('"I DON\'T DEAL WITH RATS."', '#ff6a6a'); Snd.sfx('deny'); scare(p, G.player.x, G.player.z); return; }
  const price = d.price;
  G.save.product[k]--; G.save.cash += price; p.sold = (p.sold || 0) + 1; recordSale(k);
  toast('SOLD ' + PRODUCT[k].one + ' +' + fmt$(price), '#7dff8a'); Snd.sfx('cash');
  crime('sale', p.x, p.z);
  G.stats.sales = (G.stats.sales || 0) + 1;
  if (p.sold >= 3) { p.kind = 'ped'; p.state = 'walk'; p.home = null; const b = p.spot; if (b) b.cool = G.t + 150; toast('THAT BUYER\'S DONE FOR NOW', '#bbbbbb'); }
  routeSale(k, price, p);
  if (G.onSale) G.onSale();
}
// random people pay a bit less than corner buyers, and saying no can go badly for you
// a random person: offer what they'd want if you have it, else your best. Something they don't want is a harder sell.
function offerFor(p) {
  const pr = G.save.product, hood = hoodAt(p.x, p.z);
  if (!p.want) p.want = wantFor(hood);
  const k = pr[p.want] > 0 ? p.want : DRUG_KEYS.filter(k => pr[k] > 0).sort((a, b) => sellPrice(b, hood) - sellPrice(a, hood))[0];
  return { k, price: Math.round(sellPrice(k, hood) * 0.8 * (k === p.want ? 1 : SETTLE_PAY)), off: k !== p.want };
}
function offer(p) {
  const pl = G.player; if (!carrying()) return;
  const o = offerFor(p), k = o.k;
  p.asked = 'no'; p.a = angTo(p.x, p.z, pl.x, pl.z); p.state = 'stand'; p.spd = 0; p.faceP = true;
  const back = ms => setTimeout(() => { if (!p.dead && p.kind === 'ped' && p.state === 'stand' && !p.home) { p.state = 'walk'; p.faceP = false; } }, ms);
  const hood = hoodAt(p.x, p.z);
  let yes = 0.35 + (hood === 'flats' || hood === 'docks' ? 0.15 : hood === 'hills' ? -0.15 : 0) + (G.night ? 0.1 : 0);
  if (o.off) yes *= 0.6;   // not what they're into
  if (G.save.cred < 25) yes = 0.1;
  if (Math.random() < yes) {
    p.asked = 'yes';
    const price = o.price;
    G.save.product[k]--; G.save.cash += price; recordSale(k);
    toast(pick(['"YEAH, ALRIGHT."', '"FINALLY. YES."', '"KEEP IT QUIET."']) + ' SOLD ' + PRODUCT[k].one + ' +' + fmt$(price), '#7dff8a'); Snd.sfx('cash');
    crime('sale', p.x, p.z); G.stats.sales = (G.stats.sales || 0) + 1;
    routeSale(k, price, p);
    if (G.onSale) G.onSale();
    back(1200);
    return;
  }
  const r = Math.random();
  if (r < 0.04) {   // undercover
    p.asked = 'cop';
    toast('"UNDERCOVER. YOU\'RE UNDER ARREST."', '#ff3a3a'); Snd.sfx('alarm');
    G.actionLock = true;
    setTimeout(() => { G.actionLock = false; if (!G.player.dead && G.onBusted) G.onBusted(); }, 1400);
    return;
  }
  if (r < 0.19) {   // calls it in
    toast('"I\'M CALLING THE COPS!"', '#ff6a6a');
    scare(p, pl.x, pl.z); setHeat(Math.max(G.heat, 1));
    return;
  }
  back(4500);
  toast(pick(['"NAH, I\'M GOOD."', '"NOT INTERESTED."', '"GET AWAY FROM ME."']) + ' MUG THEM OR WALK AWAY', '#ffd23a');
  Snd.sfx('deny');
}
// any home you own: walk in, even with cops on you. Making it home clears your heat.
function enterSafe(id) {
  if (G.onEnterSafe) G.onEnterSafe(id || G.save.home);
}
function storeCar(id) {
  const c = G.player.car;
  if (heatLevel() >= 1) { toast('LOSE THE HEAT FIRST', '#ff6a6a'); return; }
  const cap = capOf(id);
  if (!hasRoom(id)) { toast('THIS GARAGE IS FULL (' + cap + ' CAR' + (cap > 1 ? 'S' : '') + '). TRY ANOTHER HOME', '#ff6a6a'); return; }
  const rec = c.rec || newRec(c.type, c.color, c.owned);   // bought cars keep their tag
  stored(rec); delete rec.from; gar(id).push(rec);
  exitCar(true);
  // the car goes inside
  const i = G.cars.indexOf(c); if (i >= 0) { R.scene.remove(c.m.root); G.cars.splice(i, 1); }
  toast('STORED IN THE GARAGE', '#7dff8a'); Snd.sfx('door');
  if (G.autosave) G.autosave('CAR STORED');
}
function sellToChop() {
  const c = G.player.car;
  if (heatLevel() >= 1) { toast(NAMES.chop + ': "NOT WHILE IT\'S HOT."', '#ff6a6a'); return; }
  const price = chopPrice(c);
  exitCar(true);
  const i = G.cars.indexOf(c); if (i >= 0) { R.scene.remove(c.m.root); G.cars.splice(i, 1); }
  G.save.cash += price; G.stats.chopped = (G.stats.chopped || 0) + 1;
  toast('SOLD TO ' + NAMES.chop + ' +' + fmt$(price), '#7dff8a'); Snd.sfx('cash');
  if (G.autosave) G.autosave('SIDE JOB DONE');
}
// stores, the pharmacy and businesses: walk inside (interior.js). Downtown stores and the pharmacy have a guard.
function enterPlace(t) {
  const P = t.place;
  enterRoom(t.kind, P, {
    guards: t.guards, bizId: t.biz || null,
    onRobbed: I => { P.cool = G.t + 300; routeRobbed(P, I && I.take); if (!G.mission) onHeatClear(() => { if (!G.mission && G.autosave) G.autosave('ROBBERY DONE'); }); },
  });
}

// ---------------------------------------------------------------- per-frame
let lastArea = '';
export function updatePlayer(dt) {
  const pl = G.player;
  if (pl.dead) return;
  pl.sinceShot += dt; pl.shootT -= dt; pl.quietT = Math.max(0, (pl.quietT || 0) - dt);
  if (!pl.car && R.head) R.head.visible = false;   // headlights only while you're driving
  pl.punch = Math.max(0, pl.punch - dt * 2.5); pl.hurtT = Math.max(0, pl.hurtT - dt);
  pl.carHitCd = Math.max(0, (pl.carHitCd || 0) - dt);
  if (pl.ejectFromDead && pl.car) { pl.ejectFromDead = false; exitCar(true); }
  pl.ejectFromDead = false;
  // weapon swap
  if (In.weaponE) {
    const o = ownedWeapons(); let i = o.indexOf(pl.weapon);
    for (let k = 0; k < o.length; k++) { i = (i + 1) % o.length; if (ammo(o[i]) > 0) break; }
    pl.weapon = o[i]; Snd.sfx('click');
  }
  if (pl.weapon !== 'fists' && ammo(pl.weapon) <= 0) pl.weapon = bestWeapon();
  // ACTION
  const acts = interactions();
  acts.sort((a, b) => (b.pri || 0) - (a.pri || 0));
  G.hud.prompt = pl.hold || G.actionLock || !acts.length || acts[0].pri === -1 ? '' : acts[0].label;   // "GET OUT" works but isn't shown
  if (In.actionE && !(pl.knock > 0) && !pl.hold && !G.actionLock && acts.length && performance.now() > (G.actBlockUntil || 0)) acts[0].fn();
  // hold-to-finish jobs (robbing, looting): stay in range
  if (pl.hold) {
    const h = pl.hold;
    const px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z;
    if (dist2(px, pz, h.x, h.z) > h.r * h.r || (h.needHold && !In.action) || (h.onFoot && pl.car)) {
      if (h.needHold && !In.action && dist2(px, pz, h.x, h.z) <= h.r * h.r) { G.hud.progress = { label: h.pausedLabel || h.label, k: h.t / h.dur }; }
      else { pl.hold = null; G.hud.progress = null; if (h.fail) h.fail(); }
    } else {
      h.t += dt; G.hud.progress = { label: h.label, k: h.t / h.dur };
      if (h.t >= h.dur) { pl.hold = null; G.hud.progress = null; h.done(); }
    }
  } else if (!G.hud.meter) G.hud.progress = null;
  if (pl.car) driveCar(dt); else onFoot(dt);
  // neighborhood banner
  const ax = pl.car ? pl.car.x : pl.x, az = pl.car ? pl.car.z : pl.z;
  const an = G.inside ? lastArea : areaName(ax, az);
  if (an !== lastArea) { lastArea = an; G.hud.area = an; G.hud.areaT = 3; }
}
function onFoot(dt) {
  const pl = G.player, m = pl.m;
  if (pl.knock > 0) { knockedDown(dt); return; }
  const [fx, fz] = fwd(G.camYaw), [rx, rz] = right(G.camYaw);
  let wx = fx * In.my + rx * In.mx, wz = fz * In.my + rz * In.mx;
  const mag = Math.min(1, Math.hypot(In.mx, In.my));
  const speed = mag < 0.05 ? 0 : (G.creep ? (G.dev === 'key' ? In.sprint : mag > 0.7) : mag > 0.7 || G.dev !== 'pad') ? T.run : T.walk;   // G.creep: sneaking around a house, so a light push walks on phones too and the keyboard walks unless you hold SHIFT
  if (mag > 0.05) { wx /= mag; wz /= mag; }
  const armed = isGun(pl.weapon);
  // aim + shoot
  const W = WEAPONS[pl.weapon];
  pl.target = (In.shoot || pl.aimT > 0) ? findTarget(armed ? W.range : 2.6, false) : (G.dev !== 'key' ? findTarget(armed ? W.range : 2.6, false) : null);
  if (In.shoot) pl.aimT = 0.6; else pl.aimT = Math.max(0, pl.aimT - dt);
  if (In.shoot && pl.shootT <= 0) shoot(false);
  // facing
  if (pl.aimT > 0) {
    // with nobody to aim at, turn to the thing in front of you that you're about to hit (melee)
    const pr = !pl.target && W.melee ? propInFront(pl.x, pl.z, G.camYaw, W.range - 0.4, 1.3) : null;
    const want = pl.target ? angTo(pl.x, pl.z, pl.target.x, pl.target.z) : pr ? angTo(pl.x, pl.z, clamp(pl.x, pr.x0, pr.x1) * 0.6 + pr.cx * 0.4, clamp(pl.z, pr.z0, pr.z1) * 0.6 + pr.cz * 0.4) : G.camYaw;
    pl.a += angWrap(want - pl.a) * Math.min(1, dt * 18);
  } else if (speed > 0) pl.a += angWrap(Math.atan2(wx, wz) - pl.a) * Math.min(1, dt * 12);
  const sp = speed * (pl.aimT > 0 ? 0.65 : 1) * (G.carry ? 0.62 : 1);   // G.carry: lugging a TV
  if (speed > 0) { const r = pushOut(pl.x + wx * sp * dt, pl.z + wz * sp * dt, 0.35); pl.x = r.x; pl.z = r.z; }
  pl.vx = speed > 0 ? wx * sp : 0; pl.vz = speed > 0 ? wz * sp : 0;   // running makes you harder to hit
  // don't stand inside cars
  for (const c of G.cars) {
    if (dist2(c.x, c.z, pl.x, pl.z) > 16) continue;
    const [cfx, cfz] = fwd(c.a), o = c.C.len / 2 - c.C.wid / 2, rr = c.C.wid / 2 + 0.4;
    for (const s of [1, -1, 0]) { const cx = c.x + cfx * o * s, cz = c.z + cfz * o * s, d2 = dist2(pl.x, pl.z, cx, cz); if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), k = (rr - d) / d; pl.x += (pl.x - cx) * k; pl.z += (pl.z - cz) * k; } }
    // getting hit by a car: one hit, you go flying off to the side and land on your back; the car keeps going
    if (Math.abs(c.v) > 5 && c.driver && !pl.carHitCd && carTouches(c, pl.x, pl.z, 0.45)) carHit(c);
  }
  pl.y = groundY(pl.x, pl.z);
  pl.ph += dt * (sp > 3 ? 11 : 7);
  m.gun.visible = armed; if (armed) setGun(m, pl.weapon, silenced(pl.weapon));
  for (const k in m.tools) m.tools[k].visible = k === pl.weapon;
  animPerson(m, pl.ph, clamp(sp / 4, 0, 1), pl.aimT > 0 && armed ? 1 : 0, pl.punch);
  // swinging a tool: up and back, then down hard
  if (pl.swing) {
    const w = pl.swing; w.t += dt; const k = w.t / w.dur;
    if (k >= 1) pl.swing = null;
    else { const a = k < 0.32 ? -2.75 * (k / 0.32) : k < 0.55 ? -2.75 + 2.35 * ((k - 0.32) / 0.23) : -0.4 * (1 - (k - 0.55) / 0.45); m.armR.rotation.x = a; m.armR.rotation.z = 0.12; m.elR.rotation.x = k < 0.32 ? -0.9 * (k / 0.32) : k < 0.55 ? -0.9 * (1 - (k - 0.32) / 0.23) : 0; if (w.k === 'sledge') { m.armL.rotation.x = a; m.armL.rotation.y = 0; m.elL.rotation.x = m.elR.rotation.x; } m.body.rotation.x = k < 0.32 ? -0.12 * (k / 0.32) : k < 0.55 ? 0.2 : 0.2 * (1 - (k - 0.55) / 0.45); }
    if (!pl.swing) { m.body.rotation.x = 0; m.armR.rotation.z = 0; }
  }
  m.root.position.set(pl.x, pl.y, pl.z); m.root.rotation.y = pl.a;
}
const carTouches = (c, x, z, pad) => { const [cfx, cfz] = fwd(c.a), o = c.C.len / 2 - c.C.wid / 2, rr = c.C.wid / 2 + pad; return [1, -1, 0].some(s => dist2(x, z, c.x + cfx * o * s, c.z + cfz * o * s) < rr * rr); };
function carHit(c) {
  const pl = G.player, sp = Math.abs(c.v), [cfx, cfz] = fwd(c.a);
  hurtPlayer(sp * 2.2, null); Snd.sfx('bump'); G.shake = Math.max(G.shake || 0, 0.25);
  pl.carHitCd = 2.2;   // one hit per run-in: nothing else can hit you until you're back up
  if (pl.dead) return;
  // thrown off to the side the car isn't going, carried a little along with it
  const side = (pl.x - c.x) * cfz - (pl.z - c.z) * cfx >= 0 ? 1 : -1, dir = Math.sign(c.v) || 1;
  let kx = cfz * side + cfx * dir * 0.5, kz = -cfx * side + cfz * dir * 0.5; const n = Math.hypot(kx, kz) || 1; kx /= n; kz /= n;
  const push = Math.min(11, 4 + sp * 0.3);
  pl.kbx = kx * push; pl.kbz = kz * push;
  pl.a = Math.atan2(-kx, -kz);   // facing the car, so you go down on your back
  pl.knock = 1.4; pl.knockT = 0; pl.hold = null; pl.aimT = 0;
  if (c.driver === 'npc' && c.ai === 'traffic') c.flee = 0;   // they don't stop for you
}
function knockedDown(dt) {
  const pl = G.player, m = pl.m;
  pl.knock -= dt; pl.knockT = (pl.knockT || 0) + dt;
  // slide out of the way, slowing fast
  const r = pushOut(pl.x + pl.kbx * dt, pl.z + pl.kbz * dt, 0.35); pl.x = r.x; pl.z = r.z;
  const f = Math.max(0, 1 - dt * 5); pl.kbx *= f; pl.kbz *= f; pl.vx = pl.vz = 0;
  // fall back fast, lie there, get up in the last 0.3s
  const k = Math.min(1, pl.knockT * 6) * Math.min(1, Math.max(0, pl.knock) / 0.3);
  m.body.rotation.x = -Math.PI / 2 * k; m.body.position.y = 0.15 * k;
  if (pl.knock <= 0) { pl.knock = 0; m.body.rotation.x = 0; m.body.position.y = 0; }
  pl.y = groundY(pl.x, pl.z);
  m.gun.visible = false; pl.swing = null; for (const k in m.tools) m.tools[k].visible = false;
  m.root.position.set(pl.x, pl.y, pl.z); m.root.rotation.y = pl.a;
}
function shoot(inCar) {
  const pl = G.player;
  let wk = pl.weapon;
  if (inCar && !isGun(wk)) { wk = bestWeapon(); if (wk === 'fists') return; pl.weapon = wk; }
  const W = WEAPONS[wk];
  pl.shootT = W.rate; pl.sinceShot = 0;
  if (W.thrown) { throwBottle(); return; }
  if (W.melee) {
    const tool = W.tool, hitAt = tool ? W.swing * 500 : 110;   // a tool lands halfway through the swing
    if (tool) { pl.swing = { t: 0, dur: W.swing, k: wk }; Snd.sfx('whiff'); } else pl.punch = 1;
    // who or what is in front: people first, unless you're here to wreck the place and nobody's a threat
    let t = pl.target && dist(pl.x, pl.z, pl.target.x, pl.target.z) < W.range ? pl.target : nearestInFront(W.range);
    const pr = propInFront(pl.x, pl.z, pl.a, W.range - 0.5);
    if (t && pr && smashBusy() && !hostile(t)) t = null;
    const car = !t && !pr && tool && !G.inside ? carInFront(W.range + 0.3) : null;
    if (!t && !pr && !car) { if (!tool) Snd.sfx('whiff'); return; }
    setTimeout(() => {
      if (G.player !== pl || pl.dead) return;
      if (t) {
        if (t.dead) return;
        Snd.sfx('punch'); hitPerson(t, W.dmg, pl, t.x, 1.4, t.z, pl.a);
        if (!t.dead) { t.knock = t.kind === 'rival' ? 0.4 : tool ? 1.6 : 1.1; if (t.kind === 'ped') crime('punch', t.x, t.z, tool ? 0.25 : 0); }
      } else if (pr) {
        const x = clamp(pl.x + Math.sin(pl.a) * 0.9, pr.x0, pr.x1), z = clamp(pl.z + Math.cos(pl.a) * 0.9, pr.z0, pr.z1);
        hitProp(pr, W.prop * (pr.kind === 'atm' ? W.atm || 1 : 1), x, clamp(1.05, pr.y0 + 0.1, Math.max(pr.y0 + 0.15, pr.y1 - 0.05)), z, pl);
      } else if (car && !car.dead) {
        damageCar(car, W.car, pl); Snd.sfx(W.car > 60 ? 'crash' : 'bump', 0.8); G.shake = Math.max(G.shake || 0, W.car > 60 ? 0.25 : 0.12);
        const x = (pl.x + car.x) / 2, z = (pl.z + car.z) / 2; burst(x, 1, z, 'debris', 5, 0.9, car.color); burst(x, 1.3, z, 'glass', 8);
        if (!car.owned) crime('punch', car.x, car.z, 0.1);
      }
    }, hitAt);
    return;
  }
  if (ammo(wk) <= 0) { Snd.sfx('empty'); toast('OUT OF AMMO', '#ff6a6a'); pl.weapon = bestWeapon(); return; }
  G.save.weapons[wk].ammo--;
  let ox, oz, oy = 1.38, ax, ay, az;
  if (inCar) {
    const c = pl.car, [rx, rz] = right(c.a);
    ox = c.x - rx * 0.9; oz = c.z - rz * 0.9; oy = 1.3;
  } else {
    const [fx, fz] = fwd(pl.a), [rx, rz] = right(pl.a);
    ox = pl.x + fx * 0.55 + rx * 0.3; oz = pl.z + fz * 0.55 + rz * 0.3;
  }
  const t = pl.target;
  if (t) { ax = t.x; az = t.z; ay = 1.15; }
  else {
    const [fx, fz] = fwd(G.camYaw);
    ax = ox + fx * W.range; az = oz + fz * W.range; ay = oy - Math.tan(G.camPitch - 0.22) * W.range * 0.5;
  }
  fire(pl, wk, ox, oy, oz, ax, ay, az, G.dev === 'key' ? 0.7 : 1);
}
// a bottle arcs ~12 units ahead (shorter if a wall's in the way) and smashes: nearby guards go look
function throwBottle() {
  const pl = G.player, s = G.save; if (!(s.bottles > 0)) return;
  s.bottles--; pl.punch = 1; Snd.sfx('whiff');
  const a = pl.target ? angTo(pl.x, pl.z, pl.target.x, pl.target.z) : G.camYaw, [fx, fz] = fwd(a);
  const ex0 = pl.x + fx * 12, ez0 = pl.z + fz * 12, k = Math.max(0.15, rayHit(pl.x, pl.z, ex0, ez0, 1.2) - 0.04);
  const ex = pl.x + fx * 12 * k, ez = pl.z + fz * 12 * k;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.12), new THREE.MeshLambertMaterial({ color: 0x3a8a3a }));
  R.scene.add(m);
  const t0 = performance.now(), sx = pl.x, sz = pl.z, dur = 550;
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / dur);
    m.position.set(sx + (ex - sx) * t, 1.5 + Math.sin(t * Math.PI) * 2.2 - t * 1.3, sz + (ez - sz) * t); m.rotation.x += 0.4;
    if (t < 1) requestAnimationFrame(step);
    else { R.scene.remove(m); m.geometry.dispose(); m.material.dispose(); const n = lure(ex, ez); if (n) toast(n === 1 ? 'A GUARD WENT TO CHECK IT OUT' : n + ' GUARDS WENT TO CHECK IT OUT', '#7dff8a'); }
  };
  requestAnimationFrame(step);
  if (s.bottles <= 0) pl.weapon = bestWeapon();
}
function carInFront(r) {
  const pl = G.player, [fx, fz] = fwd(pl.a);
  for (const d of [0.9, 1.5, r]) for (const c of G.cars) if (!c.dead && dist2(c.x, c.z, pl.x, pl.z) < 36 && carTouches(c, pl.x + fx * d, pl.z + fz * d, 0.15)) return c;
  return null;
}
function nearestInFront(r) {
  const pl = G.player; let b = null, bd = r;
  for (const p of G.peds) { if (p.dead || p.car) continue; const d = dist(pl.x, pl.z, p.x, p.z); if (d < bd && Math.abs(angWrap(angTo(pl.x, pl.z, p.x, p.z) - pl.a)) < 0.9) { bd = d; b = p; } }
  return b;
}
function driveCar(dt) {
  const pl = G.player, c = pl.car, C = c.C;
  if (c.dead || c.burning > 0 && c.burning < 1.2) { if (c.burning > 0) toast('GET OUT! IT\'S GONNA BLOW', '#ff6a1a'); }
  const gas = In.gas, brake = In.brake, steer = In.steer;
  if (gas > 0.05) { if (c.v < -0.5) c.v += C.acc * 2.2 * dt; else c.v = Math.min(C.spd, c.v + C.acc * gas * dt * (c.v < C.spd * 0.5 ? 1.2 : 0.8)); }
  else if (brake > 0.05) { if (c.v > 0.5) c.v -= C.acc * 2.4 * brake * dt; else c.v = Math.max(-7, c.v - C.acc * 0.7 * brake * dt); }
  else { c.v *= Math.max(0, 1 - dt * 0.5); c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 1.5 * dt); }
  if (In.hand) c.v *= Math.max(0, 1 - dt * 2.2);
  c.steer += (steer - c.steer) * Math.min(1, dt * 8);
  const turn = 2.15 * clamp(Math.abs(c.v) / 5, 0, 1) * Math.sign(c.v) * (1 - Math.min(0.35, Math.abs(c.v) / 90)) * (In.hand ? 1.5 : 1);
  c.a = angWrap(c.a - c.steer * turn * dt);
  moveCar(c, dt);
  Snd.setEngine(true, clamp(Math.abs(c.v) / C.spd, 0, 1));
  // shoot out the window
  pl.target = findTarget(30, true);
  if (In.shoot && pl.shootT <= 0) shoot(true);
  pl.x = c.x; pl.z = c.z;
}
// ---------------------------------------------------------------- buyers on corners (in range only)
let buyT = 0;
export function updateBuyers(dt) {
  buyT -= dt; if (buyT > 0) return; buyT = 1;
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z;
  for (const b of CITY.buyers) {
    const d = dist(px, pz, b.x, b.z);
    if (b.p && (b.p.dead || !G.peds.includes(b.p) || b.p.kind !== 'buyer')) b.p = null;
    // a corner on your sales route always has a buyer, day or night
    if (!b.p && (routeCorner(b) ? d < 120 : d < 80 && d > 30 && !(b.cool > G.t) && !G.night)) {
      b.p = addPerson('buyer', b.x, b.z, Object.assign(randomLook(), { top: 'hoodie' }), { state: 'stand', home: [b.x, b.z] });
      b.p.down = b.down; b.p.hood = b.hood; b.p.spot = b; b.p.faceP = true;
    }
  }
}
function respray() {
  if (G.t < (G.resprayT || 0)) { Snd.sfx('deny'); return; }
  const c = G.player.car, cols = ['#b01818', '#e8c030', '#1a6ae8', '#e8e8e8', '#101010', '#2a8a3a', '#8a2a8a'];
  G.resprayT = G.t + 120;
  setHeat(Math.max(0, G.heat - 2));
  try { c.color = pick(cols.filter(x => x !== c.color)); paintCar(c.m, c.color); } catch (e) { }
  toast('FRESH PAINT. -2 STARS', '#7dff8a'); Snd.sfx('cash');
}
// the gun fence: one guy in the alley behind the bar, there whenever you're near
let fenceCool = 0;
export function updateFence() {
  const F = CITY.places.fence; if (!F || G.inside) return;
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z, d = dist(px, pz, F.x, F.z);
  const f = G.fence;
  if (f && (f.dead || !G.peds.includes(f))) { if (f.dead) fenceCool = G.t + 240; G.fence = null; }
  if (!G.fence && d < 80 && G.t > fenceCool) {
    G.fence = addPerson('npc', F.x, F.z, { gender: 'm', skin: pick(['#e0ac82', '#8d5a3b', '#5a3a22']), hair: 'short', hairCol: '#1a1410', shirt: '#2a2a2e', pants: '#1a1a1e', top: 'hoodie', hat: 'beanie', capCol: '#1a1a1e' }, { state: 'stand', home: [F.x, F.z], noDespawn: true, cash: irand(80, 200) });
    G.fence.faceP = true; G.fence.isFence = true;
  }
  if (G.fence) G.fence.noDespawn = d < 140;
}
void burst; void vol; void damageCar; void HEAT; void pick;
