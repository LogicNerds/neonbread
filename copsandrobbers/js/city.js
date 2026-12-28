// The city: a 6x6 grid of blocks. Builds the meshes (merged by material), the colliders,
// the road graph for traffic, sidewalk loops for pedestrians, parking spots and the named places.
import { THREE, R, MB, TEX, MAT, VC, signTex } from './gfx.js';
import { NBLK, BLK, ROAD, PITCH, HALF, WALK, roadC, blkMin, blkCenter, WORLD, SPOTS, NAMES } from './config.js';
import { rand, irand, pick } from './state.js';

export const CITY = {
  cols: [],            // building colliders {x0,z0,x1,z1,h}
  hash: new Map(),     // cell -> collider indices
  loops: [],           // sidewalk loops: [[x,z] x4]
  parking: [],         // {x,z,a}
  places: {},          // name -> {x,z,a, door:{x,z}}
  stores: [],
  buyers: [],          // corners where buyers hang out
  debtors: [],
  blockKind: [],       // [bx][bz] -> 'down' | 'flats' | 'park' | ...
  lamps: [],
};
const CELL = 16;
const ck = (cx, cz) => cx * 1000 + cz;
export function addCol(x0, z0, x1, z1, h = 10) {
  const i = CITY.cols.length; CITY.cols.push({ x0, z0, x1, z1, h });
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
    const k = ck(cx, cz); if (!CITY.hash.has(k)) CITY.hash.set(k, []); CITY.hash.get(k).push(i);
  }
}
// colliders near a point (radius r)
const seen = new Set(), outList = [];
export function colsNear(x, z, r) {
  seen.clear(); outList.length = 0;
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
    const l = CITY.hash.get(ck(cx, cz)); if (!l) continue;
    for (const i of l) if (!seen.has(i)) { seen.add(i); outList.push(CITY.cols[i]); }
  }
  return outList;
}
// push a circle out of buildings. returns {x,z,hit,nx,nz}
const res = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
export function pushOut(x, z, r) {
  res.hit = false; res.nx = 0; res.nz = 0;
  for (let it = 0; it < 2; it++) {
    for (const c of colsNear(x, z, r + 1)) {
      const qx = Math.max(c.x0, Math.min(x, c.x1)), qz = Math.max(c.z0, Math.min(z, c.z1));
      let dx = x - qx, dz = z - qz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 < 1e-8) { // centre inside the box: push out the shortest way
        const l = x - c.x0, rr = c.x1 - x, t = z - c.z0, b = c.z1 - z, m = Math.min(l, rr, t, b);
        if (m === l) { dx = -1; dz = 0; x = c.x0 - r; } else if (m === rr) { dx = 1; dz = 0; x = c.x1 + r; } else if (m === t) { dx = 0; dz = -1; z = c.z0 - r; } else { dx = 0; dz = 1; z = c.z1 + r; }
        res.hit = true; res.nx = dx; res.nz = dz; continue;
      }
      const d = Math.sqrt(d2), k = (r - d) / d;
      x += dx * k; z += dz * k; res.hit = true; res.nx = dx / d; res.nz = dz / d;
    }
  }
  const W = WORLD - r;
  if (Math.abs(x) > WORLD + 150) { res.x = x; res.z = z; return res; }   // interiors sit far outside the city: no city walls there
  if (x < -W) { x = -W; res.hit = true; res.nx = 1; } if (x > W) { x = W; res.hit = true; res.nx = -1; }
  if (z < -W) { z = -W; res.hit = true; res.nz = 1; } if (z > W) { z = W; res.hit = true; res.nz = -1; }
  res.x = x; res.z = z; return res;
}
// segment vs buildings (2D). returns t of first hit (0..1) or 1
export function rayHit(x0, z0, x1, z1, y = 1) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  let best = 1;
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (const c of colsNear(mx, mz, len / 2 + 1)) {
    if (y > c.h) continue;
    // slab test
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (x0 < c.x0 || x0 > c.x1) continue; }
    else { let a = (c.x0 - x0) / dx, b = (c.x1 - x0) / dx; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
    if (Math.abs(dz) < 1e-9) { if (z0 < c.z0 || z0 > c.z1) continue; }
    else { let a = (c.z0 - z0) / dz, b = (c.z1 - z0) / dz; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}
export function blockAt(x, z) {
  const fx = (x + HALF - ROAD / 2) / PITCH, fz = (z + HALF - ROAD / 2) / PITCH;
  const bx = Math.floor(fx), bz = Math.floor(fz);
  if (bx < 0 || bz < 0 || bx >= NBLK || bz >= NBLK) return null;
  if ((fx - bx) * PITCH > BLK || (fz - bz) * PITCH > BLK) return null;  // on a road
  return [bx, bz];
}
export const groundY = (x, z) => blockAt(x, z) ? 0.12 : 0;
export const areaName = z => z < 0 ? NAMES.downtown : NAMES.flats;

// ---------------------------------------------------------------- build
export function buildCity() {
  const mats = {
    tower: new THREE.MeshLambertMaterial({ map: TEX.tower, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.towerE, emissiveIntensity: 0 }),
    glass: new THREE.MeshLambertMaterial({ map: TEX.glass, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.glassE, emissiveIntensity: 0 }),
    brick: new THREE.MeshLambertMaterial({ map: TEX.brick, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.brickE, emissiveIntensity: 0 }),
    stucco: new THREE.MeshLambertMaterial({ map: TEX.stucco, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.brickE, emissiveIntensity: 0 }),
    concrete: new THREE.MeshLambertMaterial({ map: TEX.concrete, vertexColors: true }),
    roof: new THREE.MeshLambertMaterial({ map: TEX.roof, vertexColors: true }),
    asphalt: new THREE.MeshLambertMaterial({ map: TEX.asphalt, vertexColors: true }),
    sidewalk: new THREE.MeshLambertMaterial({ map: TEX.sidewalk, vertexColors: true }),
    grass: new THREE.MeshLambertMaterial({ map: TEX.grass, vertexColors: true }),
    dirt: new THREE.MeshLambertMaterial({ map: TEX.dirt, vertexColors: true }),
    paint: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  MAT.glow.push(mats.tower, mats.glass, mats.brick, mats.stucco);
  const mb = {}; for (const k in mats) mb[k] = new MB();
  const props = new MB();
  const signs = [];

  // ground: one road slab under everything, plus a ring of "more city" outside
  const E = WORLD + 60;
  mb.asphalt.flat(-E, -E, E, E, 0, '#ffffff', 8);
  // dashed centre lines + crosswalks
  for (let i = 0; i <= NBLK; i++) {
    const c = roadC(i);
    for (let j = 0; j < NBLK; j++) {
      const a = blkMin(j) + 3, b = a + BLK - 6;
      for (let s = a; s < b; s += 4) {
        mb.paint.flat(c - 0.08, s, c + 0.08, s + 2, 0.02, '#c8b030');   // N-S road
        mb.paint.flat(s, c - 0.08, s + 2, c + 0.08, 0.02, '#c8b030');   // E-W road
      }
    }
    for (let j = 0; j <= NBLK; j++) {
      const cx = roadC(i), cz = roadC(j);
      // crosswalk stripes on each side of the intersection
      for (let k = -2; k <= 2; k++) {
        const o = k * 1.3;
        for (const s of [-1, 1]) {
          mb.paint.flat(cx + o - 0.35, cz + s * (ROAD / 2 + 0.3) - 0.9, cx + o + 0.35, cz + s * (ROAD / 2 + 0.3) + 0.9, 0.021, '#b8b8b0');
          mb.paint.flat(cx + s * (ROAD / 2 + 0.3) - 0.9, cz + o - 0.35, cx + s * (ROAD / 2 + 0.3) + 0.9, cz + o + 0.35, 0.021, '#b8b8b0');
        }
      }
    }
  }

  // ---- blocks
  const special = {};
  const tag = (b, name) => { special[b[0] + ',' + b[1]] = name; };
  tag(SPOTS.safehouse.b, 'safehouse'); tag(SPOTS.chop.b, 'chop'); tag(SPOTS.bar.b, 'bar'); tag(SPOTS.pharmacy.b, 'pharmacy');
  tag(SPOTS.warehouse.b, 'warehouse'); tag(SPOTS.precinct.b, 'precinct'); tag(SPOTS.park.b, 'park'); tag(SPOTS.gym.b, 'gym');
  SPOTS.stores.forEach((s, i) => tag(s.b, 'store' + i));
  for (const k of ['studio', 'rowhouse', 'penthouse', 'laundromat', 'carwash', 'pizza', 'diner', 'taco', 'hospital']) tag(SPOTS[k].b, k);

  for (let bx = 0; bx < NBLK; bx++) {
    CITY.blockKind[bx] = [];
    for (let bz = 0; bz < NBLK; bz++) {
      const x0 = blkMin(bx), z0 = blkMin(bz), x1 = x0 + BLK, z1 = z0 + BLK;
      const down = bz < NBLK / 2;
      const sp = special[bx + ',' + bz];
      CITY.blockKind[bx][bz] = sp || (down ? 'down' : 'flats');
      // sidewalk slab (raised) + inner ground
      mb.sidewalk.box(x0, 0, z0, x1, 0.12, z1, '#ffffff', 4, 'nsewt');
      const ix0 = x0 + WALK, iz0 = z0 + WALK, ix1 = x1 - WALK, iz1 = z1 - WALK;
      if (sp === 'park') mb.grass.flat(ix0, iz0, ix1, iz1, 0.125, '#ffffff', 6);
      else if (down) mb.concrete.flat(ix0, iz0, ix1, iz1, 0.125, '#d0d0cc', 6);
      else mb.dirt.flat(ix0, iz0, ix1, iz1, 0.125, '#ffffff', 6);
      // sidewalk loop for pedestrians
      const i2 = 1.8;
      CITY.loops.push([[x0 + i2, z0 + i2], [x1 - i2, z0 + i2], [x1 - i2, z1 - i2], [x0 + i2, z1 - i2]]);
      // street lamps at the corners
      for (const [lx, lz] of [[x0 + 1, z0 + 1], [x1 - 1, z0 + 1], [x1 - 1, z1 - 1], [x0 + 1, z1 - 1]]) {
        props.box(lx - 0.08, 0.12, lz - 0.08, lx + 0.08, 5.2, lz + 0.08, '#2e3034');
        CITY.lamps.push([lx, lz]);
      }
      if (sp === 'park') { buildPark(ix0, iz0, ix1, iz1, props); continue; }
      let lots;
      if (sp) lots = buildSpecial(sp, bx, bz, ix0, iz0, ix1, iz1, mb, signs);
      else lots = down ? splitLots(ix0, iz0, ix1, iz1, 2) : splitLots(ix0, iz0, ix1, iz1, 3);
      for (const L of lots) {
        if (down) {
          if (Math.random() < 0.12 && !sp) continue;           // a small plaza
          const h = rand(16, 58), glass = Math.random() < 0.4;
          const tint = pick(['#ffffff', '#e8e4dc', '#d8dce4', '#f0e8d8', '#c8ccd0']);
          building(mb[glass ? 'glass' : 'tower'], mb.roof, L, h, tint, 4);
        } else {
          if (Math.random() < 0.18 && !sp) continue;           // empty lot
          const h = rand(5, 13), brick = Math.random() < 0.6;
          const tint = brick ? pick(['#ffffff', '#e0d0c8', '#d0c0b8', '#f0e0d0']) : pick(['#ffffff', '#e8e0c8', '#d8e0d0', '#e8d0c0', '#c8d0d8']);
          building(mb[brick ? 'brick' : 'stucco'], mb.roof, L, h, tint, 4);
        }
      }
    }
  }
  // the city keeps going past the ring road (fog hides the end)
  for (let s = -WORLD - 40; s < WORLD + 40; s += 24) {
    for (const side of [-1, 1]) {
      const h = rand(10, 40), mat = Math.random() < 0.5 ? mb.tower : mb.brick;
      // north/south bands
      building(mat, mb.roof, { x0: s, z0: side < 0 ? -WORLD - 26 : WORLD + 2, x1: s + 22, z1: side < 0 ? -WORLD - 2 : WORLD + 26 }, h, '#c8c8c8', 4, true);
      building(mat, mb.roof, { x0: side < 0 ? -WORLD - 26 : WORLD + 2, z0: s, x1: side < 0 ? -WORLD - 2 : WORLD + 26, z1: s + 22 }, rand(10, 40), '#c8c8c8', 4, true);
    }
  }
  // lamp heads (glow at night)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x8a8a80 }); MAT.lamps.push(lampMat);
  const lb = new MB();
  for (const [lx, lz] of CITY.lamps) lb.box(lx - 0.25, 5.1, lz - 0.25, lx + 0.25, 5.35, lz + 0.25, '#ffffff');
  R.scene.add(new THREE.Mesh(lb.geo(), lampMat));

  for (const k in mb) if (!mb[k].empty) { const m = new THREE.Mesh(mb[k].geo(), mats[k]); R.scene.add(m); }
  if (!props.empty) R.scene.add(new THREE.Mesh(props.geo(), VC));
  for (const s of signs) R.scene.add(s);

  buildParking();
  buildBuyers();
  return CITY;
}
function splitLots(x0, z0, x1, z1, n) {
  const out = [], gap = 1.5, w = (x1 - x0 - gap * (n - 1)) / n, d = (z1 - z0 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push({ x0: x0 + i * (w + gap), z0: z0 + j * (d + gap), x1: x0 + i * (w + gap) + w, z1: z0 + j * (d + gap) + d });
  // sometimes merge two lots into one bigger building
  if (n === 2 && Math.random() < 0.35) { return [{ x0, z0, x1, z1 }]; }
  return out;
}
function building(walls, roof, L, h, tint, tile, edge) {
  walls.box(L.x0, 0, L.z0, L.x1, h, L.z1, tint, tile, 'nsew');
  roof.box(L.x0, h, L.z0, L.x1, h + 0.01, L.z1, '#ffffff', 4, 't');
  roof.box(L.x0, h, L.z0, L.x1, h + 0.6, L.z0 + 0.4, '#aaaaaa', 0, 'nsewt'); roof.box(L.x0, h, L.z1 - 0.4, L.x1, h + 0.6, L.z1, '#aaaaaa', 0, 'nsewt');
  if (!edge) addCol(L.x0, L.z0, L.x1, L.z1, h);
  else addCol(L.x0, L.z0, L.x1, L.z1, h);
}
function buildPark(x0, z0, x1, z1, props) {
  for (let i = 0; i < 14; i++) {
    const x = rand(x0 + 3, x1 - 3), z = rand(z0 + 3, z1 - 3);
    props.box(x - 0.2, 0.12, z - 0.2, x + 0.2, 2.2, z + 0.2, '#4a3422');
    const s = rand(1.2, 2.0);
    props.box(x - s, 2.0, z - s, x + s, 3.4, z + s, '#2e4a24'); props.box(x - s * 0.7, 3.4, z - s * 0.7, x + s * 0.7, 4.5, z + s * 0.7, '#36562a');
    addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4);
  }
  // fountain in the middle
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  props.box(cx - 3, 0.12, cz - 3, cx + 3, 0.7, cz + 3, '#8a8a86'); props.box(cx - 2.6, 0.7, cz - 2.6, cx + 2.6, 0.72, cz + 2.6, '#3a5a78'); props.box(cx - 0.3, 0.7, cz - 0.3, cx + 0.3, 2.2, cz + 0.3, '#8a8a86');
  addCol(cx - 3, cz - 3, cx + 3, cz + 3, 0.7);
}

// a special place: its building sits on one side of the block with the door on the sidewalk.
// side: n/s/e/w = which road the front faces. Returns the remaining lots for filler buildings.
function buildSpecial(name, bx, bz, ix0, iz0, ix1, iz1, mb, signs) {
  const def = name.startsWith('store') ? SPOTS.stores[+name.slice(5)] : SPOTS[name];
  const side = def.side;
  const cfg = {
    safehouse: { w: 12, d: 10, h: 7, mat: 'brick', tint: '#c8b8b0', sign: null },
    chop: { w: 22, d: 16, h: 8, mat: 'stucco', tint: '#b8b0a0', sign: ['AUTO BODY', '#2a2a2a', '#e8c030'] },
    bar: { w: 16, d: 12, h: 7, mat: 'brick', tint: '#a89088', sign: [NAMES.bar, '#3a0a10', '#ff4a5a'] },
    pharmacy: { w: 20, d: 14, h: 9, mat: 'stucco', tint: '#e0e0e8', sign: ['PHARMACY', '#e8e8e8', '#1a8a3a'] },
    warehouse: { w: 30, d: 20, h: 11, mat: 'stucco', tint: '#9a9a90', sign: null },
    precinct: { w: 30, d: 18, h: 14, mat: 'tower', tint: '#c8ccd4', sign: ['POLICE', '#1a2a5a', '#ffffff'] },
    gym: { w: 26, d: 16, h: 10, mat: 'glass', tint: '#ffffff', sign: ['IRON GYM', '#1a1a1a', '#ff8a1a'] },
    studio: { w: 12, d: 10, h: 9, mat: 'brick', tint: '#d8c8c0', sign: null },
    rowhouse: { w: 18, d: 10, h: 10, mat: 'brick', tint: '#c8a8a0', sign: null },
    penthouse: { w: 24, d: 18, h: 62, mat: 'glass', tint: '#f0f0ff', sign: ['THE SUMMIT', '#0a0a0a', '#e8c030'] },
    laundromat: { w: 14, d: 10, h: 6, mat: 'stucco', tint: '#d8e0e8', sign: ['LAUNDROMAT', '#2a6ab8', '#ffffff'] },
    carwash: { w: 20, d: 12, h: 6, mat: 'stucco', tint: '#e0e8f0', sign: ['CAR WASH', '#1a8ac8', '#ffffff'] },
    pizza: { w: 12, d: 10, h: 7, mat: 'brick', tint: '#e0c8b0', sign: ['PIZZA', '#c81e1e', '#ffe080'] },
    diner: { w: 16, d: 10, h: 6, mat: 'stucco', tint: '#e8e0d0', sign: ['DINER', '#1a8a9a', '#ffffff'] },
    taco: { w: 12, d: 10, h: 6, mat: 'stucco', tint: '#f0d890', sign: ['TACOS', '#2a8a3a', '#ffe040'] },
    hospital: { w: 30, d: 18, h: 16, mat: 'tower', tint: '#f0f0f4', sign: ['HOSPITAL', '#ffffff', '#d81e1e'] },
  }[name] || { w: 12, d: 10, h: 6, mat: bz < 3 ? 'stucco' : 'brick', tint: '#e0d8d0', sign: ['CORNER STORE', '#c81e1e', '#ffffff'] };
  const cxm = (ix0 + ix1) / 2, czm = (iz0 + iz1) / 2;
  let L, door, out, a;
  // front face flush with the inner edge of the sidewalk
  if (side === 'n') { L = { x0: cxm - cfg.w / 2, z0: iz0, x1: cxm + cfg.w / 2, z1: iz0 + cfg.d }; door = { x: cxm, z: iz0 }; out = { x: cxm, z: iz0 - 2.2 }; a = Math.PI; }
  if (side === 's') { L = { x0: cxm - cfg.w / 2, z0: iz1 - cfg.d, x1: cxm + cfg.w / 2, z1: iz1 }; door = { x: cxm, z: iz1 }; out = { x: cxm, z: iz1 + 2.2 }; a = 0; }
  if (side === 'w') { L = { x0: ix0, z0: czm - cfg.w / 2, x1: ix0 + cfg.d, z1: czm + cfg.w / 2 }; door = { x: ix0, z: czm }; out = { x: ix0 - 2.2, z: czm }; a = -Math.PI / 2; }
  if (side === 'e') { L = { x0: ix1 - cfg.d, z0: czm - cfg.w / 2, x1: ix1, z1: czm + cfg.w / 2 }; door = { x: ix1, z: czm }; out = { x: ix1 + 2.2, z: czm }; a = Math.PI / 2; }
  building(mb[cfg.mat], mb.roof, L, cfg.h, cfg.tint, 4);
  // door + sign on the front face
  const dx = Math.sin(a), dz = Math.cos(a), px = -dz, pz = dx;   // outward normal and along-face direction
  const dw = name === 'warehouse' || name === 'chop' ? 3 : 0.8, dh = name === 'warehouse' || name === 'chop' ? 4 : 2.3;
  const door3 = new MB();
  const fx = door.x + dx * 0.03, fz = door.z + dz * 0.03;
  door3.box(Math.min(fx - px * dw, fx + px * dw) - Math.abs(dx) * 0.05, 0.12, Math.min(fz - pz * dw, fz + pz * dw) - Math.abs(dz) * 0.05,
    Math.max(fx - px * dw, fx + px * dw) + Math.abs(dx) * 0.05, dh, Math.max(fz - pz * dw, fz + pz * dw) + Math.abs(dz) * 0.05, name === 'safehouse' ? '#5a3a1e' : '#1a1c20');
  if (name === 'safehouse') door3.box(fx - 0.15 + dx * 0.1, dh + 0.2, fz - 0.15 + dz * 0.1, fx + 0.15 + dx * 0.1, dh + 0.45, fz + 0.15 + dz * 0.1, '#ffd23a');
  const dm = new THREE.Mesh(door3.geo(), VC); signs.push(dm);
  if (cfg.sign) {
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w * 0.55, cfg.w * 0.55 / 4), new THREE.MeshBasicMaterial({ map: signTex(...cfg.sign) }));
    MAT.signs = MAT.signs || []; MAT.signs.push(sm.material);
    sm.position.set(door.x + dx * 0.08, Math.min(cfg.h - 1, dh + 1.6), door.z + dz * 0.08); sm.rotation.y = a; signs.push(sm);
  }
  const place = { x: out.x, z: out.z, a, door, name, b: [bx, bz] };
  if (name.startsWith('store')) { place.store = true; CITY.stores.push(place); }
  CITY.places[name] = place;
  // the gun fence works the back alley behind the bar
  if (name === 'bar' && side === 's') CITY.places.fence = { x: ix1 - 2.6, z: L.z0 - 2.75, a: Math.PI / 2, name: 'fence', alley: true };
  // filler buildings on the far half of the block
  const lots = [];
  const f = 1.5;
  if (side === 'n') lots.push({ x0: ix0, z0: L.z1 + f + 4, x1: ix1, z1: iz1 });
  if (side === 's') lots.push({ x0: ix0, z0: iz0, x1: ix1, z1: L.z0 - f - 4 });
  if (side === 'w') lots.push({ x0: L.x1 + f + 4, z0: iz0, x1: ix1, z1: iz1 });
  if (side === 'e') lots.push({ x0: ix0, z0: iz0, x1: L.x0 - f - 4, z1: iz1 });
  // side lots beside the special building
  if (side === 'n' || side === 's') { if (L.x0 - ix0 > 8) lots.push({ x0: ix0, z0: L.z0, x1: L.x0 - f, z1: L.z1 }); if (ix1 - L.x1 > 8) lots.push({ x0: L.x1 + f, z0: L.z0, x1: ix1, z1: L.z1 }); }
  else { if (L.z0 - iz0 > 8) lots.push({ x0: L.x0, z0: iz0, x1: L.x1, z1: L.z0 - f }); if (iz1 - L.z1 > 8) lots.push({ x0: L.x0, z0: L.z1 + f, x1: L.x1, z1: iz1 }); }
  return lots.filter(l => l.x1 - l.x0 > 6 && l.z1 - l.z0 > 6);
}
// parking: along the curb, mid-block, both sides of every road
function buildParking() {
  for (let i = 0; i <= NBLK; i++) for (let j = 0; j < NBLK; j++) {
    const c = roadC(i), m = blkCenter(j);
    for (const s of [-1, 1]) for (const o of [-12, 12]) {
      // parked facing the way traffic drives on that side (right-hand traffic: right of heading a is (-cos a, sin a))
      if (Math.random() < 0.5) CITY.parking.push({ x: c + s * 5.6, z: m + o, a: s > 0 ? Math.PI : 0 });              // N-S road
      if (Math.random() < 0.5) CITY.parking.push({ x: m + o, z: c + s * 5.6, a: s > 0 ? Math.PI / 2 : -Math.PI / 2 }); // E-W road
    }
  }
}
// buyers stand on sidewalk corners in both neighborhoods
function buildBuyers() {
  const corners = [[0, 3], [2, 4], [4, 4], [5, 5], [1, 0], [4, 1], [0, 2], [5, 3]];
  for (const [bx, bz] of corners) {
    const x0 = blkMin(bx), z0 = blkMin(bz);
    CITY.buyers.push({ x: x0 + 2.2, z: z0 + 2.2, down: bz < NBLK / 2 });
  }
  // debtors for Collections: two in the Flats, one downtown
  const d = [[3, 5, 'n'], [5, 4, 'w'], [1, 2, 's']];
  for (const [bx, bz] of d) { const x0 = blkMin(bx), z0 = blkMin(bz); CITY.debtors.push({ x: x0 + BLK / 2 + rand(-8, 8), z: bz < 3 ? z0 + BLK - 2 : z0 + 2 }); }
}
void irand; void PITCH;
