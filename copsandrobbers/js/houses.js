// Home invasions: NIGHT CREEP, HOME INVASION, WRONG HOUSE (street jobs) and NOBODY'S HOME (a street opportunity).
// They happen in the houses of La Sierra and the hillside homes of Canyon Crest (front doors: CITY.porches).
// The rooms (house, villa, trap) are in interior.js. Only grown-ups live in these houses. Ever.
import { THREE, R, MB, VS } from './gfx.js';
import { frame, PIECES, glow, tube } from './furniture.js';
import { CITY, rayHit } from './city.js';
import { G, dist, dist2, rand, irand, pick, fmt$, angWrap, angTo } from './state.js';
import { NAMES, hoodAt, HOOD_NAME, isGun, WEAPONS } from './config.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { addPerson, setHeat, heatLevel, toast, randomLook, GANG_LOOK, hurtPlayer, fire } from './world.js';
import { enterRoom, ROOMS } from './interior.js';
import { drugOpen } from './economy.js';
import { JOB_DEFS, MX, addMark, dropMark, near, obj, own, newZone, meterTick, getAway, waitForDark, hold, roomPed, payOf, pry, picks } from './jobs.js';

// a front door to hit, as a place you can walk in and out of
const doorOf = q => ({ x: q.x, z: q.z, a: Math.atan2(q.sx - q.x, q.sz - q.z), name: 'house', house: true });
export function pickHouse(hoods, minD = 0, maxD = 1e9) {
  const [px, pz] = [G.player.car ? G.player.car.x : G.player.x, G.player.car ? G.player.car.z : G.player.z];
  const all = CITY.porches.filter(q => hoods.includes(hoodAt(q.x, q.z))), ok = all.filter(q => { const d = dist(q.x, q.z, px, pz); return d > minD && d < maxD; });
  const q = pick(ok.length ? ok : all); return q ? doorOf(q) : null;
}
export const roomFor = P => hoodAt(P.x, P.z) === 'hills' ? 'villa' : 'house';

// ---------------------------------------------------------------- things worth taking: a little model you see, gone once it's yours
function itemMesh(t) {
  const b = new MB(), F = (w, d) => frame(b, -w / 2, -d / 2, w / 2, d / 2);
  if (t === 'tv') PIECES.tvOn(F(1.5, 0.3), { y: 0, on: false });
  if (t === 'laptop') PIECES.laptop(F(0.5, 0.36), { y: 0 });
  if (t === 'painting') PIECES.painting(F(1.6, 0.06), { y0: 0, y1: 1.1, k: 1, d: 0.04 });
  if (t === 'jewels') { const f = F(0.4, 0.28); f.r(0, 0, 0, 0.4, 0.14, 0.28, '#8a4a2e', 0.03); f.lean(0, 0.4, 0.02, 0.14, -0.06, 0.36, 0.03, '#8a4a2e'); f.r(0.03, 0.12, 0.03, 0.37, 0.15, 0.25, '#7a1a3a', 0.01); for (let i = 0; i < 9; i++) f.ball(0.08 + (i % 5) * 0.06, 0.165, 0.08 + (i % 3) * 0.06, 0.02, 0.02, 0.02, glow(['#ffe06a', '#e8f4ff', '#ff6ab0'][i % 3], 1.5), 0); }
  if (t === 'wallet') { const f = F(0.24, 0.18); f.r(0, 0, 0, 0.24, 0.04, 0.18, '#6a3e24', 0.018); f.x(0.04, 0.012, 0.03, 0.22, 0.03, 0.2, '#5ab05a'); f.x(0.02, 0.04, 0.03, 0.1, 0.045, 0.09, '#2a6ab8'); }
  if (t === 'jar') { tube(b, [0, 0, 0], [0, 0.26, 0], 0.12, '#cfe0d8', 14); tube(b, [0, 0.02, 0], [0, 0.17, 0], 0.123, '#5ab05a', 14); tube(b, [0, 0.26, 0], [0, 0.33, 0], 0.13, '#d8402e', 14); b.box(-0.07, 0.17, 0.115, 0.07, 0.24, 0.13, '#fff8e0'); }
  if (t === 'watch') { const f = F(0.18, 0.18); f.r(0, 0, 0, 0.18, 0.06, 0.18, '#2a2a30', 0.02); tube(b, [0, 0.1, -0.02], [0, 0.1, 0.02], 0.055, '#e8c030', 16); tube(b, [0, 0.1, 0.02], [0, 0.1, 0.024], 0.044, '#fff8e8', 14); b.round(-0.022, 0.05, -0.02, 0.022, 0.15, 0.0, 0.01, '#e8c030'); }
  return new THREE.Mesh(b.geo(), VS);
}
// put out whatever hasn't been taken yet (list: M.items = [{t, got}])
function putOut(rm, list) {
  const I = G.inside; I.extra = I.extra || [];
  rm.items.forEach((d, i) => {
    const q = list[i]; q.d = d; q.m = null; q.k = null; if (q.got) return;
    const m = q.m = itemMesh(d.t); m.position.set(rm.ox + d.at[0], d.at[1], rm.oz + d.at[2]); m.rotation.y = d.a || 0; R.scene.add(m); I.extra.push(m);
    q.k = inMark(rm.ox + d.from[0], rm.oz + d.from[1], 0x7dff8a);
  });
}
const clearItemMarks = list => { for (const q of list || []) { dropMark(q.k); q.k = null; } };
function itemActions(rm, list, sec, onTake) {
  const pl = G.player; let b = null, bd = 1.7;
  for (const q of list) if (!q.got && q.d) { const d = dist(pl.x, pl.z, rm.ox + q.d.from[0], rm.oz + q.d.from[1]); if (d < bd) { bd = d; b = q; } }
  if (!b) return [];
  const x = rm.ox + b.d.from[0], z = rm.oz + b.d.from[1];
  return [{ label: b.d.label, pri: 6, fn: () => hold('TAKING IT', sec, x, z, 2, () => { if (b.got) return; b.got = true; if (b.m && b.m.parent) b.m.parent.remove(b.m); dropMark(b.k); b.k = null; Snd.sfx('cash', 0.5); onTake(b); }) }];
}
const newItems = k => ROOMS[k].items.map(() => ({ got: false }));

// ---------------------------------------------------------------- the lock on the door
const lockOn = kind => { G.actionLock = true; G.hud.meter = { kind, wait: 0.3, pos: 0, dir: 1, speed: 0.95, zone: newZone(0.17), hits: 0, need: picks(), label: 'PICK THE LOCK: PRESS ACTION IN THE GOLD', col: '#ffd23a' }; };
const lockOff = () => { G.hud.meter = null; G.actionLock = false; };
function lockTick(dt, P, ok, miss) {
  const m = G.hud.meter; if (!m || m.kind !== 'house') return;
  meterTick(m, dt);
  if (!near(P.x, P.z, 3.5)) { lockOff(); return; }
  if (m.wait > 0) { m.wait -= dt; return; }
  if (!In.actionE) return;
  if (m.pos >= m.zone[0] && m.pos <= m.zone[1]) { m.hits++; Snd.sfx('pin'); m.zone = newZone(0.15); m.speed += 0.15; if (m.hits >= m.need) { lockOff(); ok(); } }
  else { Snd.sfx('pinfail'); m.hits = 0; m.wait = 0.3; miss(); }
}

// are you pointing something at him? a gun from across the room, a bat from up close
function threat(p, r = 9) {
  const pl = G.player, gun = isGun(pl.weapon); if (pl.dead || (!gun && !(WEAPONS[pl.weapon] || {}).tool)) return false;
  const d = dist(pl.x, pl.z, p.x, p.z); if (d > (gun ? r : 4)) return false;
  const a = angTo(pl.x, pl.z, p.x, p.z), on = pl.target === p || Math.min(Math.abs(angWrap(a - pl.a)), Math.abs(angWrap(a - G.camYaw))) < 0.75;
  return on && (d < 1.5 || rayHit(pl.x, pl.z, p.x, p.z, 1.5) >= 0.99);
}
// a small marker for indoors: a ring on the floor and an arrow over it, no tall beam
export function inMark(x, z, col) { const k = addMark(x, z, col); k.m.scale.set(0.4, 0.27, 0.4); k.m.userData.beam.scale.setScalar(0); return k; }
const at = (rm, q) => [rm.ox + q[0], rm.oz + q[1]];
// a grown-up in pajamas
const PAJAMAS = () => Object.assign(randomLook(), { top: null, hat: null, face: null, neck: null, shirt: pick(['#8aa8c8', '#c8b8a0', '#a8c8a8', '#d8c8d8']), pants: pick(['#5a6a8a', '#7a6a5a', '#4a5a4a']) });
// shooting / swinging at you
export function fights(p, dt, A, gun) {
  p.hostile = true;
  if (gun) {
    p.weapon = 'pistol'; p.m.gun.visible = true;
    if (!A.sees || A.d > 10) A.walk(G.player.x, G.player.z, 3.6);
    if (A.sees) { A.face(); p.aim = 1; p.shootT -= dt; if (p.shootT <= 0 && !G.player.dead) { p.shootT = rand(1, 1.6); fire(p, 'pistol', p.x + Math.sin(p.a) * 0.5, 1.35, p.z + Math.cos(p.a) * 0.5, G.player.x, 1.1, G.player.z, 2.6); } }
    return;
  }
  if (A.d > 1.3) A.walk(G.player.x, G.player.z, 4.6);
  else { A.face(); p.hitT = (p.hitT == null ? 0.5 : p.hitT) - dt; if (p.hitT <= 0 && !G.player.dead) { p.hitT = 1; p.punch = 1; Snd.sfx('punch'); hurtPlayer(9, p); } }
}

// ---------------------------------------------------------------- NIGHT CREEP (small, night)
// Somebody's asleep in there. Pick the lock, fill your pockets, don't wake him. Everything you do makes noise: running a lot,
// taking things a little, smashing or shooting wakes him right up. Awake = he calls the cops (2 stars) and comes at you.
// Never woke him up = +30%.
const creep = {
  id: 'creep', giver: 'fixer', night: true,
  brief: () => [['fixer', pick(['Guy in La Sierra sleeps like a rock. Nice stuff, cheap lock. Take your shoes off.', 'A house, one old lock, one guy asleep in the back. In and out. If he wakes up, that\'s on you.'])]],
  start(M) { waitForDark(); M.P = pickHouse(['flats'], 60); M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.each = payOf(260); M.items = newItems('house'); M.noise = 0; M.got = 0; M.n = 0; },
  actions(M) {
    const pl = G.player; if (G.hud.meter) return [];
    if (!G.inside) { if (pl.car || M.stage > 1 || !near(M.P.x, M.P.z, 2.4)) return []; return [M.open ? { label: 'SNEAK IN', pri: 6, fn: () => enterCreep(M) } : { label: 'PICK THE LOCK', pri: 6, fn: () => lockOn('house') }]; }
    if (!M.in) return [];
    return itemActions(ROOMS.house, M.items, 1.6, q => { M.n++; M.got += M.each; M.noise += q.d.t === 'jewels' || q.d.t === 'wallet' ? 34 : 22; toast(q.d.got + ' +' + fmt$(M.each) + (M.n === M.items.length ? '. THAT\'S EVERYTHING' : ''), '#7dff8a'); });
  },
  update(M, dt) {
    if (!G.inside) {
      lockTick(dt, M.P, () => { M.open = true; enterCreep(M); }, () => { M.noise = Math.min(70, M.noise + 18); toast('THAT WAS LOUD', '#ff6a6a'); });
      if (M.stage < 2) { obj(M, M.open ? 'GO BACK IN' : 'GET TO THE HOUSE IN ' + HOOD_NAME[hoodAt(M.P.x, M.P.z)] + ' AND PICK THE LOCK'); return; }
      obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
      const amt = M.woke ? M.got : Math.round(M.got * 1.3 / 10) * 10, tot = M.items.length;
      getAway(M, amt, { partial: M.n < tot ? 'YOU LEFT ' + (tot - M.n) + ' OF ' + tot + ' THINGS BEHIND' : null, rows: [['TAKEN', M.n + '/' + tot]].concat(M.woke ? [] : [['NEVER WOKE UP', '+30%']]), lines: [['fixer', M.woke ? 'He saw your face? Great. Here\'s your money.' : 'He\'s gonna wake up and wonder where the TV went. Beautiful.']] });
      return;
    }
    if (!M.in) return;
    const pl = G.player, o = M.owner, rm = ROOMS.house;
    if (!M.woke) {
      const sp = Math.hypot(pl.vx || 0, pl.vz || 0), d = o ? dist(pl.x, pl.z, o.x, o.z) : 20, closeK = d < 6 ? 1.5 : 1;
      if (sp > 3) M.noise += 30 * closeK * dt; else if (sp > 0.5) M.noise += (d < 3.2 ? 6 : -3) * dt; else M.noise -= 9 * dt;
      if (pl.sinceShot < 0.1 && isGun(pl.weapon) && !M.shotT) { M.noise += pl.quietT > 0 ? 40 : 100; M.shotT = 0.2; } M.shotT = Math.max(0, (M.shotT || 0) - dt);
      M.noise = Math.max(0, M.noise);
      if (M.noise > 65 && !M.stir) { M.stir = true; toast('HE\'S TOSSING AROUND. STAND STILL', '#ffd23a'); } else if (M.noise < 40) M.stir = false;
      if (M.noise >= 100) wakeUp(M);
      else if (o && !o.dead && o.state !== 'sleep') wakeUp(M);
      else if (o && o.dead) { M.woke = true; M.dead = true; G.creep = false; G.hud.gauge = null; }
    }
    if (!M.woke) G.hud.gauge = { label: M.noise > 65 ? 'NOISE: HE\'S WAKING UP' : 'NOISE', k: M.noise / 100, col: M.noise > 65 ? '#ff4a4a' : M.noise > 35 ? '#ffd23a' : '#7dff8a' };
    const tot = M.items.length; void rm;
    obj(M, (M.woke ? M.dead ? 'TAKE WHAT YOU WANT AND GET OUT' : 'HE\'S AWAKE. GET OUT' : 'DON\'T WAKE HIM UP') + ' · ' + M.n + '/' + tot + ' TAKEN' + (M.n && !M.woke ? M.n === tot ? ' · SNEAK OUT' : ' · LEAVE WHENEVER' : ''));
  },
  cleanup(M) { lockOff(); clearItemMarks(M.items); G.creep = false; G.hud.gauge = null; },
};
function enterCreep(M) {
  M.stage = Math.max(1, M.stage); dropMark(M.mark); M.mark = null;
  G.creep = !M.woke;
  enterRoom('house', M.P, { closed: true, dim: true, smashOK: true, onSmash: () => { M.noise += 45; },
    onEnter: () => {
      M.in = true; const rm = ROOMS.house; putOut(rm, M.items);
      const b = at(rm, rm.bed); if (M.dead) { M.owner = null; return; }
      const o = M.owner = roomPed('owner', b[0], b[1], PAJAMAS(), { state: M.woke ? 'up' : 'sleep', cash: irand(20, 60), a: 0 }); o.bedY = 0.62; o.hp = o.hpMax = 45;
      o.brain = (p, dt, A) => { if (p.state === 'sleep') return; fights(p, dt, A, G.save.level >= 10); };
      o.onHit = () => wakeUp(M);
      if (!M.toldWalk) { M.toldWalk = true; toast(G.dev === 'key' ? 'YOU\'RE WALKING QUIETLY. HOLD SHIFT TO RUN (LOUD)' : 'PUSH THE STICK LIGHTLY TO WALK. RUNNING IS LOUD', '#ffd23a'); }
    },
    onExit: () => {
      M.in = false; clearItemMarks(M.items); G.creep = false; G.hud.gauge = null;
      if (M.n) { M.stage = 2; return; }
      if (M.woke) { MX.fail(M, 'YOU WOKE HIM UP AND LEFT WITH NOTHING'); return; }
      M.stage = 1; M.mark = addMark(M.P.x, M.P.z);
    } });
}
function wakeUp(M) {
  if (M.woke) return; M.woke = true; G.creep = false; G.hud.gauge = null;
  const o = M.owner; setHeat(Math.max(G.heat, 2)); Snd.sfx('scream', 0.5);
  toast(pick(['"WHO\'S THERE?!"', '"HEY! GET OUT OF MY HOUSE!"']) + ' HE CALLED THE COPS', '#ff6a6a');
  if (o && !o.dead) { const rm = ROOMS.house, q = at(rm, rm.bedside); if (o.state === 'sleep') { o.x = q[0]; o.z = q[1]; } o.state = 'up'; o.m.body.rotation.x = 0; o.m.body.position.y = 0; }
}

// ---------------------------------------------------------------- HOME INVASION (mid)
// A hillside home in Canyon Crest, somebody's in. Kick the door down (the neighbors call it in: 75 seconds), get your gun on
// him before he gets to his, walk him to the safe and keep him covered while he opens it. Grab what else you can.
// Lose sight of him and he goes for the gun. If he dies, you open the safe yourself, and that takes a lot longer.
const invasion = {
  id: 'invasion', giver: 'boss',
  brief: () => [['boss', pick(['He owes me. He has a safe. He has a nice front door, too. Ruin it.', 'Man says he doesn\'t have my money. His safe says he does. Kick the door in and ask it.'])], ['boss', 'Keep your gun on him. I need him scared, not dead. Dead men don\'t know the combination.']],
  start(M) { M.P = pickHouse(['hills'], 40); M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.safe$ = payOf(4200); M.each = payOf(500); M.items = newItems('villa'); M.n = 0; M.got = 0; M.clock = 75; },
  actions(M) {
    const pl = G.player;
    if (!G.inside) {
      if (M.stage !== 0 || pl.car || !near(M.P.x, M.P.z, 2.4)) return [];
      if (!isGun(pl.weapon) && !WEAPONS[pl.weapon].tool) return [{ label: 'PULL A GUN OR A BAT FIRST', pri: 6, fn: () => Snd.sfx('deny') }];
      return [{ label: 'KICK IN THE DOOR', pri: 6, fn: () => hold('KICKING IT IN', pry(1.6), M.P.x, M.P.z, 2.8, () => { Snd.sfx('crash'); G.shake = 0.4; enterInvasion(M); }) }];
    }
    if (!M.in) return [];
    const rm = ROOMS.villa, o = M.owner, [sx, sz] = at(rm, rm.safeFront);
    if (!M.safeDone && o && !o.dead && o.mode === 'held' && dist(pl.x, pl.z, o.x, o.z) < 3.4) return [{ label: 'MAKE HIM OPEN THE SAFE', pri: 7, fn: () => { o.mode = 'march'; M.away = 0; toast('FOLLOW HIM. KEEP HIM COVERED', '#ffd23a'); } }];
    if (!M.safeDone && o && o.dead && dist(pl.x, pl.z, sx, sz) < 2) return [{ label: 'CRACK THE SAFE YOURSELF', pri: 6, fn: () => hold('CRACKING THE SAFE', pry(18), sx, sz, 2.4, () => safeOpen(M)) }];
    return itemActions(rm, M.items, 1.2, q => { M.n++; M.got += M.each; if (q.d.t === 'painting') M.art = (M.art || 0) + 1; toast(q.d.got + ' +' + fmt$(M.each), '#7dff8a'); });
  },
  update(M, dt) {
    if (!G.inside) {
      if (M.stage === 0) { obj(M, 'GET TO THE HOUSE IN ' + HOOD_NAME[hoodAt(M.P.x, M.P.z)] + ' AND KICK IN THE DOOR'); return; }
      if (M.stage === 2) { obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.got, { paintings: M.art || 0, partial: M.safeDone ? null : 'YOU NEVER GOT THE SAFE OPEN', rows: [['SAFE', M.safeDone ? fmt$(M.safe$) : 'STILL SHUT'], ['EXTRAS', M.n + '/' + M.items.length]], lines: [['boss', M.safeDone ? 'See? He had it the whole time.' : 'I sent you for a safe. You brought me his watch.']] }); }
      return;
    }
    if (!M.in) return;
    const o = M.owner, pl = G.player;
    if (M.clock > 0) {
      if (pl.sinceShot < 0.1 && isGun(pl.weapon) && !(pl.quietT > 0) && M.clock > 20) { M.clock = 20; toast('THE WHOLE STREET HEARD THAT', '#ff6a6a'); }
      M.clock -= dt;
      if (M.clock <= 0) { setHeat(Math.max(G.heat, 3)); G.inside.heatT = Math.max(G.inside.heatT, 12); toast('THE COPS ARE OUTSIDE', '#ff6a6a'); }
    }
    const t = M.clock > 0 ? ' · COPS IN ' + Math.ceil(M.clock) + 'S' : ' · THE COPS ARE HERE', ex = ' · EXTRAS ' + M.n + '/' + M.items.length;
    if (o && !o.dead && (o.mode === 'march' || o.mode === 'open') && !M.safeDone) {
      const on = threat(o);
      if (on) M.away = 0; else if ((M.away = (M.away || 0) + dt) > 2.2) goForGun(M, o);
      if (o.mode === 'open') { if (on) M.dial = (M.dial || 0) + dt; G.hud.progress = { label: on ? 'HE\'S WORKING THE DIAL. KEEP HIM COVERED' : 'KEEP YOUR EYES ON HIM!', k: (M.dial || 0) / 6 }; if (M.dial >= 6) { G.hud.progress = null; safeOpen(M); } }
    }
    obj(M, (M.safeDone ? 'GOT THE SAFE. GET OUT' + ex : !o || o.dead ? 'HE\'S DEAD. CRACK THE SAFE YOURSELF (BACK RIGHT ROOM)' : o.mode === 'shock' ? 'GET YOUR GUN ON HIM BEFORE HE GETS TO HIS' : o.mode === 'gun' ? 'HE\'S GOING FOR HIS GUN. STOP HIM' : o.mode === 'armed' ? 'HE GOT TO HIS GUN' : o.mode === 'held' ? 'WALK UP AND MAKE HIM OPEN THE SAFE' : o.mode === 'march' ? 'FOLLOW HIM TO THE SAFE' : 'KEEP HIM COVERED') + t);
  },
  cleanup(M) { clearItemMarks(M.items); dropMark(M.smark); G.hud.progress = null; },
};
function safeOpen(M) { M.safeDone = true; M.got += M.safe$; dropMark(M.smark); M.smark = null; Snd.sfx('cash'); toast('THE SAFE +' + fmt$(M.safe$) + '. GET OUT', '#7dff8a'); if (M.owner && !M.owner.dead) { M.owner.mode = 'done'; M.owner.state = 'cower'; } }
function goForGun(M, o) { if (o.dead || o.mode === 'gun' || o.mode === 'armed' || o.mode === 'done') return; o.mode = 'gun'; o.state = 'up'; toast('HE\'S GOING FOR HIS GUN!', '#ff6a6a'); Snd.sfx('scream', 0.5); }
function enterInvasion(M) {
  M.stage = 1; dropMark(M.mark); M.mark = null;
  enterRoom('villa', M.P, { closed: true, smashOK: true,
    onEnter: () => {
      M.in = true; const rm = ROOMS.villa; putOut(rm, M.items); M.smark = inMark(...at(rm, rm.safeFront));
      const who = rm.people.slice().sort(() => Math.random() - 0.5), a = at(rm, who[0]), b = at(rm, who[1]);
      const o = M.owner = roomPed('owner', a[0], a[1], randomLook(), { state: 'up', cash: irand(60, 200) }); o.hp = o.hpMax = 60; o.mode = 'shock'; o.t0 = 0;
      const w = roomPed('owner', b[0], b[1], randomLook(), { state: 'up', cash: irand(40, 120) }); w.hp = w.hpMax = 40; w.brain = (p, dt, A) => { A.face(); p.state = 'cower'; };
      toast(pick(['"WHAT THE HELL?!"', '"OH MY GOD, WHO ARE YOU?!"']), '#ffd23a'); Snd.sfx('scream', 0.6);
      o.onHit = () => { if (o.mode === 'shock') goForGun(M, o); };
      o.brain = (p, dt, A) => {
        p.t0 += dt;
        if (p.mode === 'shock') { A.face(); p.state = 'up'; if (threat(p)) { p.mode = 'held'; p.state = 'handsup'; M.away = 0; toast('"OKAY! OKAY! DON\'T SHOOT!"', '#7dff8a'); } else if (p.t0 > 3.5) goForGun(M, p); return; }
        if (p.mode === 'held') { A.face(); p.state = 'handsup'; if (threat(p)) M.away = 0; else if ((M.away = (M.away || 0) + dt) > 4) goForGun(M, p); return; }
        if (p.mode === 'gun') {
          // he runs for the dresser. Get your gun on him up close and he gives up again
          const q = at(rm, rm.gunAt); if (threat(p, 4) && dist2(p.x, p.z, q[0], q[1]) > 3) { p.mode = 'held'; p.state = 'handsup'; M.away = 0; toast('"ALRIGHT! ALRIGHT!"', '#7dff8a'); return; }
          if (dist2(p.x, p.z, q[0], q[1]) < 1) { p.mode = 'armed'; Snd.sfx('reload'); toast('HE\'S GOT A GUN!', '#ff6a6a'); } else A.walk(q[0], q[1], 4.2);
          return;
        }
        if (p.mode === 'armed') { p.state = 'up'; fights(p, dt, A, true); return; }
        if (p.mode === 'march') { const q = at(rm, rm.safeFront); p.state = 'march'; if (dist2(p.x, p.z, q[0], q[1]) < 0.5) { p.mode = 'open'; p.state = 'up'; } else A.walk(q[0], q[1], 2.3); return; }
        if (p.mode === 'open') { p.state = 'up'; p.a = Math.PI; p.aim = 1; return; }
        A.face(); p.state = 'cower';
      };
    },
    onExit: () => {
      M.in = false; clearItemMarks(M.items); dropMark(M.smark); M.smark = null; G.hud.progress = null;
      if (!M.got) { MX.fail(M, 'YOU LEFT WITH NOTHING'); return; }
      M.stage = 2; setHeat(Math.max(G.heat, 2)); if (M.clock > 0) toast('THE NEIGHBORS CALLED IT IN', '#ff6a6a');
    } });
}

// ---------------------------------------------------------------- WRONG HOUSE (mid)
// The tip says nobody's home. The tip is wrong: a crew keeps their stash there, and they're all in. Take it anyway.
// More of them are waiting outside when you come out.
const wrong = {
  id: 'wrong', giver: 'fixer',
  brief: () => [['fixer', pick(['Easy one. La Sierra, family\'s on a cruise, nobody home till Sunday. Just walk in.', 'Empty house in La Sierra. My cousin\'s neighbor swears on it. Pick the lock, grab what you want.'])]],
  start(M) { M.P = pickHouse(['flats'], 60); M.mark = addMark(M.P.x, M.P.z); M.stage = 0; M.pay = payOf(6500); M.left = G.save.level >= 20 ? 5 : 4; M.crew = []; },
  actions(M) {
    const pl = G.player; if (G.hud.meter) return [];
    if (!G.inside) { if (pl.car || M.stage > 1 || !near(M.P.x, M.P.z, 2.4)) return []; return [M.open ? { label: 'GO BACK IN', pri: 6, fn: () => enterWrong(M) } : { label: 'PICK THE LOCK', pri: 6, fn: () => lockOn('house') }]; }
    if (!M.in || M.got) return [];
    const rm = ROOMS.trap, [x, z] = at(rm, rm.stash);
    if (dist(pl.x, pl.z, x, z) < 2) return [{ label: 'TAKE THEIR STASH', pri: 6, fn: () => hold('BAGGING IT UP', 4, x, z, 2.4, () => { M.got = true; dropMark(M.smark); M.smark = null; for (const m of M.stashM || []) if (m.parent) m.parent.remove(m); Snd.sfx('cash'); toast('GOT IT. GET OUT', '#7dff8a'); }) }];
    return [];
  },
  update(M, dt) {
    if (!G.inside) {
      lockTick(dt, M.P, () => { M.open = true; enterWrong(M); }, () => toast('SLIPPED. TRY AGAIN', '#ffd23a'));
      if (M.stage === 0) { obj(M, 'GET TO THE "EMPTY" HOUSE IN ' + HOOD_NAME[hoodAt(M.P.x, M.P.z)] + ' AND PICK THE LOCK'); return; }
      if (M.stage === 1) { obj(M, 'THE STASH IS STILL IN THERE. GO BACK IN'); return; }
      const left = (M.out || []).filter(g => !g.dead && G.peds.includes(g)), [px, pz] = [G.player.car ? G.player.car.x : G.player.x, G.player.car ? G.player.car.z : G.player.z];
      if (!M.clear && left.length && left.some(g => dist(g.x, g.z, px, pz) < 70)) { obj(M, 'THEIR FRIENDS SHOWED UP: TAKE THEM OUT OR GET AWAY'); return; }
      M.clear = true; obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
      getAway(M, M.pay, { product: M.prod, lines: [['fixer', pick(['Huh. So not empty. My cousin\'s neighbor is an idiot. Good work, though.', 'In my defense, I said it would be easy. I didn\'t say for who.'])]] });
      return;
    }
    if (!M.in) return;
    M.t += dt; M.left = M.crew.filter(g => !g.dead).length;
    if (!M.sprung && M.t > 1.3) { M.sprung = true; M.crew.forEach((g, i) => { g.wake = i < 2 ? 0 : 2 + i * 1.2; }); Snd.sfx('scream', 0.4); toast(M.again ? '"HE CAME BACK!"' : pick(['"WHO THE HELL IS THIS?" WRONG HOUSE', '"YO! SOMEBODY\'S IN HERE!" WRONG HOUSE']), '#ff6a6a'); }
    if (M.sprung) for (const g of M.crew) if (!g.dead && !g.aggro) { g.wake -= dt; if (g.wake <= 0 || g.hp < g.hpMax) g.aggro = true; }
    obj(M, M.got ? 'GET OUT' : M.sprung ? 'IT\'S A STASH HOUSE. TAKE THEIR STASH (BACK LEFT ROOM)' + (M.left ? ' · ' + M.left + ' OF THEM LEFT' : '') : 'LOOK AROUND');
  },
  cleanup(M) { lockOff(); dropMark(M.smark); },
};
function enterWrong(M) {
  M.again = M.stage === 1; M.stage = 1; M.t = 0; M.sprung = false; dropMark(M.mark); M.mark = null;
  enterRoom('trap', M.P, { closed: true, dim: true, smashOK: true,
    onEnter: () => {
      M.in = true; const rm = ROOMS.trap, n = M.left; M.crew = [];
      for (let i = 0; i < n; i++) { const q = at(rm, rm.crew[i]), g = roomPed('gang', q[0], q[1], GANG_LOOK(), { weapon: i === 3 ? 'smg' : 'pistol', cash: irand(50, 200), state: 'stand' }); g.enemy = true; g.sentry = true; g.blind = true; g.aggro = false; g.home = q; g.homeA = rand(-3, 3); g.hp = g.hpMax = 50; M.crew.push(g); }
      M.smark = inMark(...at(rm, rm.stash));
      // what's on the table: bricks of cash and bags
      const b = new MB(), [tx, tz] = rm.stashTop; for (let i = 0; i < 7; i++) { const x = tx - 0.8 + (i % 4) * 0.5, z = tz - 0.25 + (i > 3 ? 0.45 : 0), h = 0.94 + (i % 3) * 0.08; b.round(x, 0.8, z, x + 0.36, h, z + 0.22, 0.05, i % 2 ? '#5ab05a' : '#f4f0e6'); b.box(x + 0.15, 0.8, z - 0.003, x + 0.21, h + 0.003, z + 0.223, i % 2 ? '#3a7a3a' : '#c8a860'); }
      const m = new THREE.Mesh(b.geo(), VS); m.position.set(rm.ox, 0, rm.oz); R.scene.add(m); G.inside.extra = (G.inside.extra || []).concat(m); M.stashM = [m];
    },
    onExit: () => {
      M.in = false; dropMark(M.smark); M.smark = null;
      if (!M.got) { M.mark = addMark(M.P.x, M.P.z); return; }
      M.stage = 2; M.prod = { pills: 8 }; if (drugOpen('coke')) M.prod.coke = 5;
      M.out = []; for (let i = 0; i < 3; i++) { const a = M.P.a + (i - 1) * 0.9, g = own(M, addPerson('gang', M.P.x + Math.sin(a) * 24, M.P.z + Math.cos(a) * 24, GANG_LOOK(), { mission: true, noDespawn: true, weapon: i === 1 ? 'smg' : 'pistol', cash: irand(40, 140) })); g.enemy = true; g.aggro = true; M.out.push(g); }
      toast('THEIR FRIENDS ARE OUTSIDE', '#ff6a6a'); Snd.sfx('alarm');
    } });
}

Object.assign(JOB_DEFS, { creep, invasion, wrong });

// ---------------------------------------------------------------- NOBODY'S HOME (street opportunity; opps.js runs it)
// The family's on vacation and nobody's watching the house. 45 seconds inside before the neighbor calls it in.
export const nobody = ({ finish, end, money }) => ({
  setup(O) {
    O.P = pickHouse(['flats', 'hills'], 60, 260); if (!O.P) return false;
    O.room = roomFor(O.P); O.items = newItems(O.room); O.x = O.P.x; O.z = O.P.z; O.stage = 0; O.n = 0; O.got = 0; O.clock = 45;
    O.msg = 'A FAMILY IN ' + HOOD_NAME[hoodAt(O.x, O.z)] + ' IS ON VACATION. NOBODY\'S WATCHING THE HOUSE';
    return true;
  },
  obj: O => O.in ? 'GRAB WHAT YOU CAN (' + O.n + '/' + O.items.length + ')' + (O.clock > 0 ? ' · THE NEIGHBOR CALLS IN ' + Math.ceil(O.clock) + 'S' : ' · THE NEIGHBOR CALLED. GET OUT') : 'BREAK INTO THE EMPTY HOUSE',
  actions(O) {
    const pl = G.player;
    if (!G.inside) {
      if (O.stage !== 0 || pl.car || !near(O.P.x, O.P.z, 2.4)) return [];
      return [{ label: O.open ? 'GO BACK IN' : 'BREAK IN', pri: 6, fn: () => O.open ? enterEmpty(O, finish, end) : hold('FORCING THE DOOR', pry(3), O.P.x, O.P.z, 2.8, () => { O.open = true; enterEmpty(O, finish, end); }) }];
    }
    if (!O.in) return [];
    return itemActions(ROOMS[O.room], O.items, 1.2, q => { const a = money(250, 550); O.n++; O.got += a; G.save.cash += a; if (q.d.t === 'painting') G.save.paintings = (G.save.paintings || 0) + 1; toast(q.d.got + ' +' + fmt$(a), '#7dff8a'); });
  },
  update(O, dt) {
    if (!O.in || O.clock <= 0) return;
    O.clock -= dt; if (O.clock <= 0) { setHeat(Math.max(G.heat, 2)); toast('THE NEIGHBOR SAW YOU. COPS ARE COMING', '#ff6a6a'); Snd.sfx('alarm'); }
  },
  track: O => !!O.in, over: O => clearItemMarks(O.items),
});
function enterEmpty(O, finish, end) {
  enterRoom(O.room, O.P, { closed: true, dim: true, smashOK: true, opp: O,
    onEnter: () => { O.in = true; putOut(ROOMS[O.room], O.items); },
    onExit: () => { O.in = false; clearItemMarks(O.items); if (G.opp !== O) return; if (O.n) finish(O, fmt$(O.got)); else if (O.clock <= 0) end(O, null, null, 'YOU LEFT WITH NOTHING'); } });
}
