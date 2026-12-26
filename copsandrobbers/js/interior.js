// Store interiors: walk through the door and a real 3D room loads (same camera and controls).
// Corner stores have a clerk and customers; bigger places add armed security guards.
// The clerk can hit the alarm or pull a shotgun, customers run / cower / play hero, and you can
// rob the register, the shelves and the customers.
import { THREE, R, MB, VC, TEX, tileTex, setInside, setHandsUp } from './gfx.js';
import { addCol, pushOut, rayHit } from './city.js';
import { G, rand, irand, pick, clamp, dist, dist2, angWrap, angTo, fmt$ } from './state.js';
import { NAMES, SKINS, HAIR_COLS } from './config.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { addPerson, removePerson, randomLook, COP_LOOK, crime, setHeat, heatLevel, hurtPlayer, fire, toast, dropCash, HEAT } from './world.js';

const fwd = a => [Math.sin(a), Math.cos(a)];

// ---------------------------------------------------------------- the rooms (built once, far outside the city)
// Each room: origin (ox, oz), size, door on the +z wall. Positions below are local to the origin.
export const ROOMS = {
  store: {
    ox: 700, oz: 0, w: 16, d: 12, name: 'CORNER STORE',
    clerk: [-1, -4.8], counter: [-4, -4.2, 2, -3.4], register: [-1, -3.4],
    shelves: [[-4.2, 0, -3.2, 3.6], [3.2, 0, 4.2, 3.6], [-7.7, -3, -7.1, 4.5], [7.1, -3, 7.7, 4.5]],
    loot: [[-2.6, 1.8], [2.6, 1.8], [-6.4, 2.5], [6.4, 2.5]],
    walk: [[-5.5, 1], [-1.5, 2.2], [1.5, 2.2], [5.5, 1], [-1.2, -1.8], [1.6, -2], [0, 3.8], [-5.5, -2], [5.5, -2]],
    guardSpots: [[5.8, -4.6]],
  },
  pharmacy: {
    ox: 780, oz: 0, w: 22, d: 16, name: 'PHARMACY',
    clerk: [0, -6.6], counter: [-6, -5.8, 6, -5], register: [-3, -5],
    shelves: [[-7.5, -2, -6.5, 4.5], [-1.8, -2, -0.8, 4.5], [0.8, -2, 1.8, 4.5], [6.5, -2, 7.5, 4.5], [-10.7, -4, -10.1, 6.5], [10.1, -4, 10.7, 6.5]],
    loot: [[-5.7, 1.5], [-2.6, 2], [2.6, 2], [5.7, 1.5]],
    stock: [4.5, -4.4],                               // behind-the-counter stock for the After Hours job
    walk: [[-4.2, 0], [4.2, 0], [-4.2, 5.5], [4.2, 5.5], [-9, -3], [9, -3], [0, -3.6], [0, 6]],
    guardSpots: [[-8.5, -4.5], [8.5, 5.5]],
    guardRoute: [[-8.6, -3.6], [8.6, -3.6], [8.6, 6.2], [-8.6, 6.2]],
  },
};
const WALL_H = 4;
export function buildRooms() {
  const floor = new THREE.MeshLambertMaterial({ map: tileTex(), vertexColors: true });
  const walls = new THREE.MeshLambertMaterial({ map: TEX.stucco, vertexColors: true });
  for (const k in ROOMS) {
    const rm = ROOMS[k], ox = rm.ox, oz = rm.oz, hw = rm.w / 2, hd = rm.d / 2, t = 0.3;
    const fb = new MB(), wb = new MB(), pb = new MB();
    fb.flat(ox - hw, oz - hd, ox + hw, oz + hd, 0, '#ffffff', 2);
    // walls (door gap 2.4 wide in the +z wall)
    const wall = (x0, z0, x1, z1) => { wb.box(x0, 0, z0, x1, WALL_H, z1, k === 'pharmacy' ? '#e8eef0' : '#f0e0c0', 4); addCol(x0, z0, x1, z1, WALL_H); };
    wall(ox - hw - t, oz - hd - t, ox + hw + t, oz - hd);
    wall(ox - hw - t, oz - hd, ox - hw, oz + hd + t);
    wall(ox + hw, oz - hd, ox + hw + t, oz + hd + t);
    wall(ox - hw - t, oz + hd, ox - 1.2, oz + hd + t);
    wall(ox + 1.2, oz + hd, ox + hw + t, oz + hd + t);
    // ceiling with light panels, and a dark doorway
    pb.box(ox - hw - t, WALL_H, oz - hd - t, ox + hw + t, WALL_H + 0.2, oz + hd + t, '#d8d4c8', 0, 'b');
    for (let x = -hw + 3; x < hw - 1; x += 5) for (let z = -hd + 2.5; z < hd - 1; z += 4) pb.box(ox + x - 0.9, WALL_H - 0.06, oz + z - 0.3, ox + x + 0.9, WALL_H - 0.01, oz + z + 0.3, '#fffbe8', 0, 'b');
    pb.box(ox - 1.2, 0, oz + hd + t, ox + 1.2, 2.6, oz + hd + t + 0.05, '#0a0c12', 0, 'n');
    pb.box(ox - 1.4, 2.6, oz + hd - 0.01, ox + 1.4, 2.8, oz + hd + t + 0.02, '#3a3e46');
    // counter + register (+ a hinge piece so nobody walks behind it)
    const [c0, cz0, c1, cz1] = rm.counter;
    pb.box(ox + c0, 0, oz + cz0, ox + c1, 1.05, oz + cz1, '#5a3a24'); pb.box(ox + c0 - 0.02, 1.05, oz + cz0 - 0.02, ox + c1 + 0.02, 1.12, oz + cz1 + 0.02, '#c8c0b0');
    addCol(ox + c0, oz + cz0, ox + c1, oz + cz1, 1.1);
    pb.box(ox + c1, 0, oz - hd, ox + c1 + 0.4, 1.05, oz + cz1, '#5a3a24'); addCol(ox + c1, oz - hd, ox + c1 + 0.4, oz + cz1, 1.1);
    pb.box(ox + c0 - 0.4, 0, oz - hd, ox + c0, 1.05, oz + cz1, '#5a3a24'); addCol(ox + c0 - 0.4, oz - hd, ox + c0, oz + cz1, 1.1);
    const [rx, rz] = rm.register;
    pb.box(ox + rx - 0.35, 1.12, oz + rz - 0.55, ox + rx + 0.35, 1.45, oz + rz - 0.15, '#2a2a30'); pb.box(ox + rx - 0.25, 1.45, oz + rz - 0.5, ox + rx + 0.25, 1.6, oz + rz - 0.35, '#3a8a5a');
    // back wall shelving behind the counter
    pb.box(ox + c0, 0, oz - hd, ox + c1, 2.6, oz - hd + 0.5, '#7a5a3a');
    for (let y = 0.5; y < 2.5; y += 0.6) for (let x = c0 + 0.2; x < c1 - 0.2; x += 0.45) pb.box(ox + x, y, oz - hd + 0.05, ox + x + 0.35, y + 0.32, oz - hd + 0.45, pick(k === 'pharmacy' ? ['#e8e8f0', '#d84a4a', '#4a8ad8', '#f0f0f0'] : ['#d84a2a', '#e8c030', '#2a7ad8', '#4aa84a', '#e8e8e8', '#8a2a8a']));
    // aisle shelves with products
    for (const [x0, z0, x1, z1] of rm.shelves) {
      pb.box(ox + x0, 0, oz + z0, ox + x1, 1.8, oz + z1, '#8a8a90');
      addCol(ox + x0, oz + z0, ox + x1, oz + z1, 1.8);
      for (let y = 0.25; y < 1.7; y += 0.5) for (let z = z0 + 0.15; z < z1 - 0.2; z += 0.42) {
        const col = pick(['#d84a2a', '#e8c030', '#2a7ad8', '#4aa84a', '#e8e8e8', '#c86ad8', '#ff8a2a', '#3ad8c8']);
        pb.box(ox + x0 - 0.06, y, oz + z, ox + x0 + 0.1, y + 0.3, oz + z + 0.32, col);
        pb.box(ox + x1 - 0.1, y, oz + z, ox + x1 + 0.06, y + 0.3, oz + z + 0.32, col);
      }
    }
    // a drinks cooler in the store
    if (k === 'store') { pb.box(ox + 4.8, 0, oz - hd + 0.1, ox + 7.9, 2.3, oz - hd + 1.0, '#c8d8e8'); pb.box(ox + 4.9, 0.2, oz - hd + 1.0, ox + 7.8, 2.2, oz - hd + 1.02, '#6a9ac8'); addCol(ox + 4.8, oz - hd + 0.1, ox + 7.9, oz - hd + 1.0, 2.3); }
    R.scene.add(new THREE.Mesh(fb.geo(), floor), new THREE.Mesh(wb.geo(), walls), new THREE.Mesh(pb.geo(), VC));
  }
}

// ---------------------------------------------------------------- entering / leaving
// opt: { closed, guards, payout, onRobbed, onExit, stock:{label,dur,done}, mission }
export function enterRoom(kind, place, opt = {}) {
  const rm = ROOMS[kind], pl = G.player;
  G.frozen = true; G.hud.fade = 1; Snd.sfx('door');
  setTimeout(() => {
    G.inside = { kind, rm, place, opt, t: 0, rob: null, alarm: false, robbed: false, panic: false, looted: {}, ran: 0, copsIn: false, heatT: 0, emptied: false };
    pl.x = rm.ox; pl.z = rm.oz + rm.d / 2 - 2.6; pl.a = Math.PI; pl.y = 0;
    G.camYaw = Math.PI; G.camPitch = 0.2;
    setInside(true, opt.dim);
    spawnPeople(rm, opt);
    G.frozen = false; G.hud.fade = 0;
    G.hud.area = rm.name; G.hud.areaT = 2;
  }, 380);
}
export function leaveRoom(silent) {
  const I = G.inside; if (!I) return;
  const finish = () => {
    for (const p of G.peds.slice()) if (p.room) removePerson(p);
    G.inside = null;
    setInside(false);
    const P = I.place, a = P.a || 0;
    G.player.x = P.x + Math.sin(a) * 0.6; G.player.z = P.z + Math.cos(a) * 0.6; G.player.a = a;
    G.camYaw = a; G.camPitch = 0.25;
    G.frozen = false; G.hud.fade = 0; G.hud.progress = null;
    if (!silent && I.opt.onExit) I.opt.onExit(I);
  };
  if (silent) { finish(); return; }
  G.frozen = true; G.hud.fade = 1; Snd.sfx('door');
  setTimeout(finish, 380);
}
function spawnPeople(rm, opt) {
  const L = (x, z) => [rm.ox + x, rm.oz + z];
  if (!opt.closed) {
    const [cx, cz] = L(...rm.clerk);
    const c = addPerson('clerk', cx, cz, Object.assign(randomLook(), { top: null, shirt: rm === ROOMS.pharmacy ? '#e8f0f0' : '#c81e1e', hat: rm === ROOMS.store ? 'cap' : null, capCol: '#c81e1e' }), { state: 'idle', noDespawn: true, a: 0, cash: irand(10, 40) });
    c.room = true; c.home = [cx, cz]; c.hp = c.hpMax = 45; c.sneaky = Math.random() < 0.35;
    G.inside.clerk = c;
    const n = irand(2, 4);
    for (let i = 0; i < n; i++) {
      const [wx, wz] = L(...pick(rm.walk));
      const p = addPerson('customer', wx + rand(-0.5, 0.5), wz + rand(-0.5, 0.5), randomLook(), { state: 'browse', noDespawn: true, cash: irand(15, 90) });
      p.room = true; p.wp = pick(rm.walk); p.pers = Math.random() < 0.45 ? 'runner' : Math.random() < 0.65 ? 'cower' : 'hero';
      if (p.pers === 'hero') p.hp = p.hpMax = 45;
    }
  }
  const ng = opt.guards || 0;
  for (let i = 0; i < ng; i++) {
    const [gx, gz] = L(...rm.guardSpots[i % rm.guardSpots.length]);
    const g = addPerson('guard', gx, gz, { gender: Math.random() < 0.3 ? 'f' : 'm', skin: pick(SKINS), hair: 'short', hairCol: pick(HAIR_COLS), shirt: '#5a5e66', pants: '#1a1a1e', hat: 'cap', capCol: '#1a1a1e' }, { state: 'idle', noDespawn: true, weapon: 'pistol', cash: irand(20, 60) });
    g.room = true; g.hp = g.hpMax = 70; g.ri = 0; g.patrol = !!(opt.closed && rm.guardRoute);
  }
}
export function resetRoom() { if (G.inside) leaveRoom(true); }

// ---------------------------------------------------------------- interactions inside
export function roomActions() {
  const I = G.inside, pl = G.player, rm = I.rm, out = [];
  const L = (x, z) => [rm.ox + x, rm.oz + z];
  const near = (x, z, r) => dist2(pl.x, pl.z, x, z) < r * r;
  // leave
  const [dx, dz] = L(0, rm.d / 2 - 0.4);
  if (near(dx, dz, 1.8)) out.push({ label: 'LEAVE', pri: 4, fn: () => leaveRoom() });
  // the register
  const [rx, rz] = L(rm.register[0], rm.register[1] + 0.9);
  const c = I.clerk;
  if (c && !I.robbed && !I.rob && near(rx, rz, 2.6)) {
    if (!c.dead && c.state !== 'fight') out.push({ label: 'STICK UP THE CLERK', pri: 5, fn: startRob });
    else out.push({ label: 'EMPTY THE REGISTER', pri: 5, fn: () => holdJob('EMPTYING THE REGISTER', 3.5, rx, rz, 2.6, payout) });
  }
  // job stock (After Hours)
  if (I.opt.stock && !I.stockDone && rm.stock) { const [sx, sz] = L(...rm.stock); if (near(sx, sz, 2.4)) out.push({ label: I.opt.stock.label, pri: 5, fn: () => holdJob(I.opt.stock.hold || 'CLEANING OUT THE SHELVES', I.opt.stock.dur || 5, sx, sz, 2.6, () => { I.stockDone = true; I.opt.stock.done(I); }) }); }
  // shelves
  rm.loot.forEach((sp, i) => {
    if (I.looted[i]) return;
    const [lx, lz] = L(...sp);
    if (near(lx, lz, 1.6)) out.push({ label: 'GRAB STUFF OFF THE SHELF', pri: 3, fn: () => holdJob('STUFFING YOUR POCKETS', 1.4, lx, lz, 2, () => { I.looted[i] = true; const a = irand(20, 60); G.save.cash += a; toast('+' + fmt$(a), '#7dff8a'); Snd.sfx('cash'); }) });
  });
  // customers with their hands up
  for (const p of G.peds) {
    if (!p.room || p.dead || p.kind !== 'customer' || p.robbedBy) continue;
    if ((p.state === 'cower' || p.state === 'handsup') && dist(pl.x, pl.z, p.x, p.z) < 2.2) out.push({ label: 'ROB THEM', pri: 4, fn: () => robCustomer(p) });
  }
  return out;
}
function holdJob(label, dur, x, z, r, done) {
  G.player.hold = { label, t: 0, dur, x, z, r, onFoot: true, done, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') };
}
function robCustomer(p) {
  p.robbedBy = true; const a = p.cash || irand(15, 60); p.cash = 0;
  G.save.cash += a; toast('ROBBED A CUSTOMER +' + fmt$(a), '#7dff8a'); Snd.sfx('cash');
  G.stats.mugs = (G.stats.mugs || 0) + 1;
}
function startRob() {
  const I = G.inside, pl = G.player;
  if (pl.weapon === 'fists') { toast('PULL YOUR GUN FIRST', '#ffd23a'); Snd.sfx('deny'); return; }
  I.rob = { t: 0, dur: 5, away: 0 };
  I.panic = true;
  const c = I.clerk; c.state = 'handsup';
  Snd.sfx('scream', 0.7);
  aggroGuards();
}
function payout() {
  const I = G.inside;
  if (I.robbed) return;
  I.robbed = true; I.rob = null;
  const amt = I.opt.payout || irand(200, 480);
  G.save.cash += amt; toast('REGISTER EMPTIED +' + fmt$(amt), '#7dff8a'); Snd.sfx('cash');
  G.stats.stores = (G.stats.stores || 0) + 1;
  if (G.onCrime) G.onCrime('store');
  // the store has cameras: you're on the news either way
  // 2 stars for a store job, a little more if the alarm went off or a customer called it in
  setHeat(Math.min(5, Math.max(G.heat + 0.3, I.alarm || I.called ? 2.5 : 2)));
  if (I.opt.onRobbed) I.opt.onRobbed(I);
}
function alarm() {
  const I = G.inside; if (I.alarm) return;
  I.alarm = true; Snd.sfx('alarm');
  toast('THE CLERK HIT THE SILENT ALARM', '#ff6a6a');
  setHeat(Math.max(G.heat, 2));
}
function aggroGuards() { for (const p of G.peds) if (p.room && p.kind === 'guard' && !p.dead && !p.hostile) { p.hostile = true; p.state = 'fight'; } }

// ---------------------------------------------------------------- per-frame (robbery + reactions)
export function updateRoom(dt) {
  const I = G.inside; if (!I) return;
  const pl = G.player;
  I.t += dt;
  const armed = pl.weapon !== 'fists';
  // drawing a gun near people panics the room
  if (!I.panic && armed && pl.aimT > 0) I.panic = true;
  // the robbery: keep your gun on the clerk
  const c = I.clerk;
  if (I.rob && c) {
    if (c.dead || c.state === 'fight') { I.rob = null; G.hud.progress = null; }
    else {
      const d = dist(pl.x, pl.z, c.x, c.z);
      const facing = Math.abs(angWrap(angTo(pl.x, pl.z, c.x, c.z) - pl.a)) < 0.7 || pl.target === c;
      const cover = armed && d < 9 && facing && !pl.dead;
      if (cover) { I.rob.t += dt; I.rob.away = 0; }
      else {
        I.rob.away += dt;
        if (I.rob.away > 1.3) { I.rob.away = -99; clerkReacts(); }
      }
      G.hud.progress = { label: cover ? 'KEEP YOUR GUN ON THE CLERK' : 'EYES ON THE CLERK!', k: I.rob.t / I.rob.dur };
      if (I.rob && I.rob.t >= I.rob.dur) { G.hud.progress = null; payout(); }
    }
  }
  // a sneaky clerk goes for the shotgun when you turn your back after the robbery
  if (c && I.robbed && c.sneaky && !c.dead && c.state !== 'fight') {
    const facing = Math.abs(angWrap(angTo(pl.x, pl.z, c.x, c.z) - pl.a)) < 1.2;
    I.backT = facing ? 0 : (I.backT || 0) + dt;
    if (I.backT > 1.6) { c.sneaky = false; clerkFights(); }
  }
  // Heat while inside: the cops are outside, and after a while they come in
  if (heatLevel() >= 1) {
    HEAT.evade = 0; I.heatT += dt;
    if (I.heatT > 18 && !I.copsIn && !G.noCops) {
      I.copsIn = true;
      const rm = I.rm;
      for (let i = 0; i < 2; i++) { const p = addPerson('cop', rm.ox + (i ? 0.8 : -0.8), rm.oz + rm.d / 2 - 0.8, COP_LOOK(), { state: 'chase', noDespawn: true }); p.room = true; p.aggro = true; }
      toast('COPS ARE COMING IN', '#ff6a6a');
    }
  }
  // walk out the door
  const dz = I.rm.oz + I.rm.d / 2 - 0.2;
  if (I.t > 1.5 && Math.abs(pl.x - I.rm.ox) < 1.1 && pl.z > dz && !G.frozen) leaveRoom();
}
function clerkReacts() {
  if (Math.random() < 0.5) alarm(); else clerkFights();
}
function clerkFights() {
  const c = G.inside.clerk; if (!c || c.dead) return;
  c.state = 'fight'; c.hostile = true; c.weapon = 'shotgun'; c.m.gun.visible = true; c.shootT = 0.7;
  toast('THE CLERK PULLED A SHOTGUN!', '#ff6a6a'); Snd.sfx('reload');
  G.inside.panic = true;
}
// called by world.js when someone in a room gets hit
export function roomHit(p, by) {
  const I = G.inside; if (!I) return;
  I.panic = true;
  if (p.kind === 'guard') { p.hostile = true; p.state = 'fight'; }
  if (p.kind === 'customer') { if (p.pers === 'hero') { p.state = 'cower'; p.pers = 'cower'; } }
  if (by === G.player) aggroGuards();
}

// ---------------------------------------------------------------- AI for clerk / customers / guards
export function roomAI(p, dt) {
  const I = G.inside; if (!I) return;
  const pl = G.player, rm = I.rm;
  const tx = pl.x, tz = pl.z, d = dist(p.x, p.z, tx, tz);
  const walk = (x, z, sp) => { const a = angTo(p.x, p.z, x, z); p.a += angWrap(a - p.a) * Math.min(1, dt * 10); p.spd = sp; const [fx, fz] = fwd(p.a); const r = pushOut(p.x + fx * sp * dt, p.z + fz * sp * dt, 0.35); p.x = r.x; p.z = r.z; };
  const face = () => { p.a += angWrap(angTo(p.x, p.z, tx, tz) - p.a) * Math.min(1, dt * 8); };
  const shoot = (wk, acc, every) => {
    p.aim = 1; face();
    p.shootT -= dt;
    if (p.shootT <= 0 && !pl.dead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99) { p.shootT = every(); const [fx, fz] = fwd(p.a); fire(p, wk, p.x + fx * 0.5, 1.35, p.z + fz * 0.5, tx, 1.1, tz, acc); }
  };
  if (p.kind === 'clerk') {
    if (p.state === 'fight') shoot('shotgun', 2.2, () => rand(1.2, 1.8));
    else if (p.state === 'handsup' || (I.robbed && p.state !== 'fight')) { p.state = 'handsup'; face(); }
    else if (I.panic) { p.state = 'handsup'; face(); }
    else { face(); }
    return;
  }
  if (p.kind === 'customer') {
    if (p.state === 'cower' || p.state === 'handsup') { face(); return; }
    if (!I.panic) {
      // browse the aisles
      const [wx, wz] = [rm.ox + p.wp[0], rm.oz + p.wp[1]];
      if (dist2(p.x, p.z, wx, wz) < 0.6) { p.pause = (p.pause || 0) + dt; if (p.pause > rand(1.5, 4)) { p.pause = 0; p.wp = pick(rm.walk); } }
      else walk(wx, wz, 1.3);
      return;
    }
    if (p.pers === 'runner') {
      const ex = rm.ox, ez = rm.oz + rm.d / 2 + 1;
      walk(ex, ez, 5.4);
      if (p.z > rm.oz + rm.d / 2 - 0.3) {
        // out the door — they'll call it in
        I.ran++; removePerson(p);
        if (!I.called) { I.called = true; toast('A CUSTOMER RAN OUT. THEY\'RE CALLING THE COPS', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); }
      }
      return;
    }
    if (p.pers === 'hero') {
      p.hostile = true; p.state = 'hero';
      if (d > 1.2) walk(tx, tz, 5.2);
      else { face(); p.hitT = (p.hitT || 0.4) - dt; if (p.hitT <= 0) { p.hitT = 1.1; p.punch = 1; Snd.sfx('punch'); hurtPlayer(4, p); } }
      if (!p.said) { p.said = true; toast(pick(['"NOT IN MY STORE!"', '"I\'VE SEEN THIS IN MOVIES!"', '"HEY! PUT IT DOWN!"']), '#ffd23a'); }
      return;
    }
    p.state = 'cower';   // cower: hands up, on their knees
    return;
  }
  if (p.kind === 'guard') {
    // closed stores (night jobs): the guard walks a route and spots you if you're in front of them
    if (!p.hostile) {
      if (I.panic && dist(p.x, p.z, tx, tz) < 18) { p.hostile = true; }
      if (p.patrol) {
        const route = rm.guardRoute, [gx, gz] = [rm.ox + route[p.ri][0], rm.oz + route[p.ri][1]];
        if (dist2(p.x, p.z, gx, gz) < 0.5) p.ri = (p.ri + 1) % route.length; else walk(gx, gz, 1.4);
        const ahead = Math.abs(angWrap(angTo(p.x, p.z, tx, tz) - p.a)) < 0.9;
        if (d < 11 && ahead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99) { p.hostile = true; toast('THE GUARD SPOTTED YOU', '#ff6a6a'); Snd.sfx('alarm'); }
      } else if (armedNear(p, 12)) { p.hostile = true; }
      return;
    }
    p.state = 'fight';
    if (d > 13 || rayHit(p.x, p.z, tx, tz, 1.3) < 0.99) walk(tx, tz, 3.6);
    shoot('pistol', 2.4 + d * 0.05, () => rand(0.8, 1.3));
  }
}
function armedNear(p, r) { const pl = G.player; return pl.weapon !== 'fists' && pl.aimT > 0 && dist(p.x, p.z, pl.x, pl.z) < r; }
void clamp; void In; void dropCash; void NAMES;
