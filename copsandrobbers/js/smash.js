// Breaking things. Every counter, shelf, washer, table, window... in a shop is its own object ("prop"): it has strength (hp),
// a price tag (val), and it breaks apart into rubble. interior.js builds them; fists, tools and guns all go through hitProp().
import { THREE, R, MB, VC, VS, burst, casts } from './gfx.js';
import { CITY, addCol } from './city.js';
import { G, rand, pick, clamp, dist, angWrap, angTo } from './state.js';
import { Snd } from './audio.js';
import { toast, setHeat } from './world.js';

// hp: a bat does 34 a swing. val: what it costs to replace. mat: how it sounds
const KINDS = {
  window: { hp: 30, val: 600, mat: 'glass' }, mirror: { hp: 30, val: 300, mat: 'glass' }, tv: { hp: 30, val: 1200, mat: 'glass' }, case: { hp: 34, val: 1500, mat: 'glass' }, cooler: { hp: 60, val: 1800, mat: 'glass' },
  register: { hp: 40, val: 800, mat: 'metal' }, table: { hp: 45, val: 250, mat: 'wood' }, chairs: { hp: 40, val: 200, mat: 'wood' }, art: { hp: 20, val: 200, mat: 'wood' }, couch: { hp: 70, val: 600, mat: 'wood' },
  shelf: { hp: 80, val: 500, mat: 'metal' }, goods: { hp: 70, val: 600, mat: 'wood' }, counter: { hp: 110, val: 700, mat: 'wood' }, washer: { hp: 110, val: 900, mat: 'metal' }, vending: { hp: 120, val: 2500, mat: 'glass' },
  bed: { hp: 90, val: 700, mat: 'wood' }, dresser: { hp: 70, val: 400, mat: 'wood' }, kitchen: { hp: 110, val: 900, mat: 'wood' }, fridge: { hp: 110, val: 1100, mat: 'metal' }, stand: { hp: 50, val: 200, mat: 'wood' },
  atm: { hp: 300, val: 3000, mat: 'metal' },
  cabinet: { hp: 80, val: 2200, mat: 'glass' }, rack: { hp: 50, val: 700, mat: 'wood' }, bench: { hp: 60, val: 250, mat: 'wood' }, planter: { hp: 50, val: 200, mat: 'wood' }, kiosk: { hp: 80, val: 1400, mat: 'glass' }, booth: { hp: 110, val: 2500, mat: 'glass' }, kitchen2: { hp: 110, val: 600, mat: 'wood' }, felt2: { hp: 110, val: 1800, mat: 'wood' },
  oven: { hp: 200, val: 4000, mat: 'metal' }, barber: { hp: 90, val: 1200, mat: 'metal' }, crates: { hp: 40, val: 150, mat: 'wood' },
};
// The models are only made while you're in the room: all of them at once would be a lot for a phone to hold
const none = new THREE.BufferGeometry(); let seeds = 0, glassM = null, artM = null;
none.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
function make(p) {
  if (p.m.geometry !== none) return;
  // the same "random" goods every visit
  const real = Math.random; let q = p.seed; Math.random = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const b = new MB(); try { p.build(b); } finally { Math.random = real; }
  const geo = b.geo(); geo.translate(-p.cx, 0, -p.cz); geo.computeBoundingSphere(); p.m.geometry = geo;
  p.cols = []; for (let i = 0; i < b.c.length; i += 3 * Math.max(6, Math.floor(b.c.length / 3 / 12 / 6) * 6)) p.cols.push(new THREE.Color(Math.min(1, b.c[i]), Math.min(1, b.c[i + 1]), Math.min(1, b.c[i + 2])));
  p.y0 = 9; p.y1 = 0; for (let i = 1; i < b.p.length; i += 3) { p.y0 = Math.min(p.y0, b.p[i]); p.y1 = Math.max(p.y1, b.p[i]); }
  if (b.glass) { const g = b.glass.geo(); g.translate(-p.cx, 0, -p.cz); glassM = glassM || new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.26, depthWrite: false }); p.m.add(new THREE.Mesh(g, glassM)); }
  if (b.art) { const g = b.art.geo(); g.translate(-p.cx, 0, -p.cz); if (!artM) { const t = new THREE.TextureLoader().load('img/cabinets.png'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; artM = new THREE.MeshBasicMaterial({ map: t }); } p.m.add(new THREE.Mesh(g, artM)); }
}
function unmake(p) { if (p.m.geometry === none) return; p.m.geometry.dispose(); p.m.geometry = none; for (const c of p.m.children.slice()) { c.geometry.dispose(); p.m.remove(c); } }
// add one to a room. box = its bounds (world units), build(b) draws it into a mesh builder, solid = you bump into it
export function addProp(rm, kind, x0, z0, x1, z1, h, build, solid = true) {
  const K = KINDS[kind], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m = casts(new THREE.Mesh(none, VS)); m.position.set(cx, 0, cz); m.visible = false; R.scene.add(m);
  const p = { kind, mat: K.mat, hp: K.hp, hpMax: K.hp, val: K.val, x0, z0, x1, z1, cx, cz, y0: 0, y1: h, h, m, build, seed: (++seeds * 48271 * 69621) % 2147483647 || 1, cols: [], col: solid ? addCol(x0, z0, x1, z1, h) : null, dead: false, shakeT: 0 };
  (rm.props = rm.props || []).push(p);
  return p;
}
// ---- walking in and out: what you broke stays broken for 5 minutes (every store on a block shares one room, so it's kept per place)
const WRECK_T = 300;
export function showProps(rm, place) {
  const W = place && place.wreck && G.t < place.wreck.t ? place.wreck : null; if (place && !W) place.wreck = null;
  (rm.props || []).forEach((p, i) => { make(p); p.dead = !!(W && W.dead.has(i)); p.hp = p.hpMax; p.m.visible = !p.dead; p.m.rotation.set(0, 0, 0); p.m.position.set(p.cx, 0, p.cz); p.shakeT = 0; if (p.col) p.col.off = p.dead; });
  clearRubble();
  if (W) for (const p of rm.props) if (p.dead) scatter(p, 5, true);
}
export function hideProps(rm, place) {
  const dead = new Set(); (rm.props || []).forEach((p, i) => { if (p.dead) dead.add(i); p.m.visible = false; unmake(p); if (p.col) p.col.off = false; });
  if (place && dead.size) place.wreck = { t: G.t + WRECK_T, dead };
  clearRubble(); G.pops = [];
}
export const roomWorth = rm => (rm.props || []).reduce((t, p) => t + p.val, 0);
// a fair amount of damage to ask for: part of what the place is worth, but never more than `hp` worth of swinging
export function damageGoal(rm, part, hp) {
  const tot = roomWorth(rm), all = (rm.props || []).reduce((t, p) => t + p.hpMax, 0) || 1;
  return Math.max(500, Math.round(Math.min(tot * part, tot / all * hp) / 100) * 100);
}

// ---------------------------------------------------------------- rubble: one instanced mesh for every chunk on the floor
const MAXC = 260; let chunks = null, list = [], next = 0;
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
function mesh() {
  if (chunks) return chunks;
  chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), MAXC);
  chunks.frustumCulled = false; chunks.count = 0; R.scene.add(chunks); return chunks;
}
function clearRubble() { list = []; next = 0; if (chunks) chunks.count = 0; }
function put(c, i) { E.set(c.rx, c.ry, c.rz); Q.setFromEuler(E); M4.compose(V.set(c.x, c.y, c.z), Q, S.set(c.sx, c.sy, c.sz)); chunks.setMatrixAt(i, M4); }
function scatter(p, n, settled) {
  const m = mesh(), fl = 0.02;
  for (let k = 0; k < n; k++) {
    const i = next; next = (next + 1) % MAXC;
    const big = Math.random() < 0.4, c = { x: rand(p.x0, p.x1), z: rand(p.z0, p.z1), y: settled ? 0 : rand(Math.max(0.1, p.y0), Math.max(0.3, p.y1)), vx: rand(-2, 2), vz: rand(-2, 2), vy: rand(0.5, 3.2), rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), w: rand(-9, 9), sx: big ? rand(0.25, 0.6) : rand(0.08, 0.24), sy: p.mat === 'glass' ? 0.03 : rand(0.05, 0.16), sz: big ? rand(0.15, 0.4) : rand(0.08, 0.22), still: settled };
    if (settled) { c.rx = c.rz = 0; c.y = fl + c.sy / 2; c.x += rand(-0.5, 0.5); c.z += rand(-0.5, 0.5); }
    list[i] = c; m.count = Math.max(m.count, i + 1); put(c, i); m.setColorAt(i, pick(p.cols));
  }
  m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
export function updateSmash(dt) {
  const I = G.inside; if (!I || !I.rm || !I.rm.props) return;
  for (const p of I.rm.props) if (p.shakeT > 0) {
    p.shakeT -= dt; const k = Math.max(0, p.shakeT) * 0.5, sag = p.hp < p.hpMax * 0.5 ? 0.05 : 0;
    p.m.rotation.set(rand(-k, k) * 0.3 + sag * 0.5, 0, rand(-k, k) * 0.3 + (p.lean || 0) * sag); p.m.position.set(p.cx + rand(-k, k) * 0.25, 0, p.cz + rand(-k, k) * 0.25);
  }
  let moved = false;
  list.forEach((c, i) => {
    if (!c || c.still) return; moved = true;
    c.vy -= 11 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.w * dt; c.rz += c.w * 0.7 * dt;
    if (c.y < 0.02 + c.sy / 2) { c.y = 0.02 + c.sy / 2; if (Math.abs(c.vy) < 1.2) { c.still = true; c.rx = 0; c.rz = 0; } else { c.vy *= -0.35; c.vx *= 0.6; c.vz *= 0.6; c.w *= 0.5; } }
    put(c, i);
  });
  if (moved) chunks.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- hitting things
// what there is to break where you are: the room's things, or the ATMs out on the street (atm.js)
const around = () => G.inside ? G.inside.rm && G.inside.rm.props : CITY.atms;
const edge = (p, x, z) => [clamp(x, p.x0, p.x1), clamp(z, p.z0, p.z1)];
// the closest breakable thing in front of you, within reach
export function propInFront(x, z, a, reach, cone = 1.1) {
  const L = around(); if (!L) return null;
  let b = null, bs = 1e9;
  for (const p of L) {
    if (p.dead) continue;
    const [ex, ez] = edge(p, x, z), d = dist(x, z, ex, ez); if (d > reach) continue;
    const off = d < 0.05 ? 0 : Math.min(Math.abs(angWrap(angTo(x, z, ex, ez) - a)), Math.abs(angWrap(angTo(x, z, p.cx, p.cz) - a))); if (off > cone) continue;
    const s = off + d * 0.8; if (s < bs) { bs = s; b = p; }
  }
  return b;
}
// a bullet's path: the first breakable thing it hits. loose = aimed at nothing in particular, so low things count too
export function propRay(ox, oy, oz, dx, dz, pitch, maxT, loose) {
  const L = around(); if (!L) return null;
  let b = null, bt = maxT + 0.35;   // + a bit: the wall of the thing itself is what stopped the shot
  for (const p of L) {
    if (p.dead) continue;
    let t0 = 0, t1 = bt;
    for (const [o, d, lo, hi] of [[ox, dx, p.x0, p.x1], [oz, dz, p.z0, p.z1]]) {
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t0 = 1e9; continue; }
      let a = (lo - 0.05 - o) / d, c = (hi + 0.05 - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    }
    if (t0 > t1 || t0 >= bt) continue;
    const y = oy + Math.tan(pitch) * t0; if (!loose && (y < p.y0 - 0.1 || y > p.y1 + 0.1)) continue;
    bt = t0; b = p;
  }
  return b ? { p: b, t: bt } : null;
}
export function hitProp(p, dmg, x, y, z, by) {
  if (p.hit) { p.hit(dmg, x, y, z, by); return; }   // an ATM on the street
  const I = G.inside; if (!I || p.dead) return;
  const mine = by === G.player;
  if (I.opt.bizId && G.save.biz[I.opt.bizId]) { if (mine && !(I.ownT > G.t)) { I.ownT = G.t + 4; toast('THAT\'S YOUR OWN STUFF', '#ffd23a'); } return; }
  const d = Math.min(p.hp, dmg), worth = p.val * d / p.hpMax; p.hp -= d;
  p.shakeT = 0.35; p.lean = p.lean || (Math.random() < 0.5 ? -1 : 1);
  const col = '#' + pick(p.cols).getHexString();
  burst(x, y, z, 'debris', 4, 0.8, col); if (p.mat === 'glass') burst(x, y, z, 'glass', 6); else if (p.mat === 'metal') burst(x, y, z, 'spark', 4);
  if (p.hp <= 0) {
    p.dead = true; p.m.visible = false; if (p.col) p.col.off = true;
    scatter(p, clamp(Math.round(((p.x1 - p.x0) + (p.z1 - p.z0)) * 4), 7, 16));
    burst(p.cx, Math.min(1.2, p.y1 * 0.7), p.cz, 'debris', 12, 1.3, col); if (p.mat === 'glass') burst(p.cx, Math.min(1.6, p.y1 * 0.8), p.cz, 'glass', 18, 1.3);
    Snd.sfx(p.mat === 'glass' ? 'glass' : 'crash', p.mat === 'glass' ? 1 : 0.7); if (p.mat !== 'wood') Snd.sfx('bump', 0.6);
    if (mine) G.shake = Math.max(G.shake || 0, 0.22);
    if (mine && p.kind === 'atm' && G.atmOpen) G.atmOpen(p);
  } else Snd.sfx(p.mat === 'glass' ? 'glass' : 'bump', 0.8);
  if (!mine) return;
  I.damage = (I.damage || 0) + worth;
  // what it cost, floating up (hits close together add up into one number)
  const L = G.pops = G.pops || [], last = L[L.length - 1];
  if (last && last.p === p && last.t > 0.75) { last.amt += worth; last.t = 1.1; } else L.push({ p, x, y: Math.max(1.3, y + 0.3), z, amt: worth, t: 1.1 });
  if (L.length > 8) L.shift();
  if (I.opt.onSmash) I.opt.onSmash(worth, p);
  // guards who don't know you're here come to look
  for (const g of G.peds) if (g.room && g.kind === 'guard' && !g.dead && !g.hostile && !(g.lureT > 6)) { g.lureTo = [x + rand(-0.8, 0.8), z + rand(-0.8, 0.8)]; g.lureT = 8; }
  // not part of the job? then it's vandalism: the room panics and the cops get called
  const ok = typeof I.opt.smashOK === 'function' ? I.opt.smashOK() : I.opt.smashOK;
  if (ok || I.opt.closed) return;
  if (!I.panic) { I.panic = true; Snd.sfx('scream', 0.6); }
  const want = I.damage > 12000 ? 3 : I.damage > 4000 ? 2 : 1;
  if (G.heat < want && !(I.smashHeat >= want)) { I.smashHeat = want; setHeat(want); toast(want === 1 ? 'SOMEBODY CALLED THE COPS' : 'YOU\'RE WRECKING THE PLACE', '#ff6a6a'); }
}
export const smashBusy = () => { const I = G.inside; if (!I) return !!(G.mission && G.mission.id === 'atms'); return !!(I && (typeof I.opt.smashOK === 'function' ? I.opt.smashOK() : I.opt.smashOK)); };
