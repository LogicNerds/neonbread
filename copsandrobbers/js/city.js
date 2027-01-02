// Builds the city you're in (cities/*.js, loaded by useCity in config.js): the meshes (merged by material), the colliders,
// sidewalk loops for pedestrians, parking spots, street signs and the named places. unloadCity() takes it all down again.
import { THREE, R, MB, TEX, MAT, VC, VS, signTex, tex, casts } from './gfx.js';
import { NBX, NBZ, BLK, ROAD, HALFX, HALFZ, WALK, MAP, roadX, roadZ, blkMinX, blkMinZ, blkCenterX, blkCenterZ, WORLDX, WORLDZ, SPOTS, NAMES, hoodOf, hoodAt, HOOD_NAME, cellAt, segKind, hasRoad, isCorner, allSegs, streetName } from './config.js';
import { G, rand, irand, pick } from './state.js';
import { PIECES, frame } from './furniture.js';

export const CITY = {
  id: null, group: null,
  cols: [],            // building colliders {x0,z0,x1,z1,h}
  hash: new Map(),     // cell -> collider indices
  loops: [],           // sidewalk loops: [[x,z] x4]
  parking: [],         // {x,z,a}
  stalls: [],          // the mall's parking lot
  places: {},          // name -> {x,z,a, door:{x,z}, hood}
  stores: [],
  buyers: [],          // corners where buyers hang out
  lamps: [],
  yards: [],           // container yards: { L, stacks: [{ x, z0, z1, col }] }
  atms: [],            // the ones on the street (atm.js uses and breaks them)
  porches: [],         // front doors of houses: { x, z, sx, sz (where a car stops outside), block }
  lots: [],            // parking lots (ground level, no curb): { x0, z0, x1, z1 }
};
const CELL = 16;
const ck = (cx, cz) => cx * 1000 + cz;
let building_ = false;   // true while the city itself is being built (shop and home walls are added later and outlive it)
// car: only cars bump into it (the walking street). post: a lamp post or a trunk, solid but too thin to hide behind
export function addCol(x0, z0, x1, z1, h = 10, car = false, post = false) {
  const i = CITY.cols.length, C = { x0, z0, x1, z1, h, car, post, city: building_ }; CITY.cols.push(C);
  for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
    const k = ck(cx, cz); if (!CITY.hash.has(k)) CITY.hash.set(k, []); CITY.hash.get(k).push(i);
  }
  return C;   // set .off = true to switch it off (something got smashed)
}
// colliders near a point (radius r)
const seen = new Set(), outList = [];
export function colsNear(x, z, r) {
  seen.clear(); outList.length = 0;
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
    const l = CITY.hash.get(ck(cx, cz)); if (!l) continue;
    for (const i of l) if (!seen.has(i)) { seen.add(i); if (!CITY.cols[i].off) outList.push(CITY.cols[i]); }
  }
  return outList;
}
// push a circle out of buildings. returns {x,z,hit,nx,nz}
const res = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
export function pushOut(x, z, r) {
  res.hit = false; res.nx = 0; res.nz = 0;
  for (let it = 0; it < 2; it++) {
    for (const c of colsNear(x, z, r + 1)) {
      if (c.car && r < 0.6) continue;   // people walk right through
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
  const WX = WORLDX - r, WZ = WORLDZ - r;
  if (Math.abs(x) > WORLDX + 150 || Math.abs(z) > WORLDZ + 300) { res.x = x; res.z = z; return res; }   // interiors sit far outside the city: no city walls there
  if (x < -WX) { x = -WX; res.hit = true; res.nx = 1; } if (x > WX) { x = WX; res.hit = true; res.nx = -1; }
  if (z < -WZ) { z = -WZ; res.hit = true; res.nz = 1; } if (z > WZ) { z = WZ; res.hit = true; res.nz = -1; }
  res.x = x; res.z = z; return res;
}
// segment vs buildings (2D). returns t of first hit (0..1) or 1
export function rayHit(x0, z0, x1, z1, y = 1) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  let best = 1;
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (const c of colsNear(mx, mz, len / 2 + 1)) {
    if (c.car || c.post || y > c.h) continue;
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
// the block under a point (merged blocks include the road that used to run through them), or null on a road
export function blockAt(x, z) {
  const c = cellAt(Math.floor((x + HALFX - ROAD / 2) / (BLK + ROAD)), Math.floor((z + HALFZ - ROAD / 2) / (BLK + ROAD)));
  return c && x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 ? c : null;
}
export function groundY(x, z) {
  if (blockAt(x, z)) { for (const L of CITY.lots) if (x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1) return 0; return 0.12; }
  return onWalk(x, z) ? 0.12 : 0;   // the walking street is paved at curb height
}
// can a car go straight from a to b without clipping a lamp post or a tree? (drivers use it before they cut a corner)
export function clearOfPosts(x0, z0, x1, z1, pad = 1.25) {
  const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1;
  for (const c of colsNear((x0 + x1) / 2, (z0 + z1) / 2, Math.sqrt(L2) / 2 + 2)) {
    if (!c.post) continue;
    const px = (c.x0 + c.x1) / 2, pz = (c.z0 + c.z1) / 2, t = ((px - x0) * dx + (pz - z0) * dz) / L2;
    if (t <= 0 || t >= 1) continue;
    if (Math.hypot(x0 + dx * t - px, z0 + dz * t - pz) < pad) return false;
  }
  return true;
}
export function onWalk(x, z) {
  const i = Math.round((x + HALFX) / (BLK + ROAD)), j = Math.floor((z + HALFZ - ROAD / 2) / (BLK + ROAD));
  return segKind('v', i, j) === 'walk' && Math.abs(x - roadX(i)) <= ROAD / 2 && z >= blkMinZ(j) && z <= blkMinZ(j) + BLK;
}
export const areaName = (x, z) => HOOD_NAME[hoodAt(x, z)];

// ---------------------------------------------------------------- build
export function unloadCity() {
  if (!CITY.group) return;
  CITY.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== VC && o.material !== VS) { if (o.material.map && o.material.map.userData.own) o.material.map.dispose(); o.material.dispose(); } });
  R.scene.remove(CITY.group); CITY.group = null;
  for (const k in CITY.mats) MAT[k] = (MAT[k] || []).filter(m => !CITY.mats[k].includes(m));
  const keep = CITY.cols.filter(c => !c.city);
  for (const k of ['cols', 'loops', 'parking', 'stalls', 'stores', 'buyers', 'lamps', 'yards', 'lots', 'porches', 'atms']) CITY[k].length = 0;
  CITY.hash.clear(); CITY.places = {}; CITY.id = null; CITY.court = null;
  for (const c of keep) { CITY.cols.push(c); const i = CITY.cols.length - 1; for (let cx = Math.floor(c.x0 / CELL); cx <= Math.floor(c.x1 / CELL); cx++) for (let cz = Math.floor(c.z0 / CELL); cz <= Math.floor(c.z1 / CELL); cz++) { const k = ck(cx, cz); if (!CITY.hash.has(k)) CITY.hash.set(k, []); CITY.hash.get(k).push(i); } }   // same objects: shops hold on to theirs
}
export function buildCity() {
  unloadCity(); building_ = true;
  CITY.id = MAP.id; const scene = CITY.group = new THREE.Group(); R.scene.add(scene);
  const had = {}; for (const k of ['glow', 'lamps', 'pools', 'signs']) had[k] = (MAT[k] || []).slice();
  const mats = {
    tower: new THREE.MeshLambertMaterial({ map: TEX.tower, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.towerE, emissiveIntensity: 0 }),
    glass: new THREE.MeshLambertMaterial({ map: TEX.glass, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.glassE, emissiveIntensity: 0 }),
    brick: new THREE.MeshLambertMaterial({ map: TEX.brick, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.brickE, emissiveIntensity: 0 }),
    stucco: new THREE.MeshLambertMaterial({ map: TEX.stucco, vertexColors: true, emissive: 0xffffff, emissiveMap: TEX.stuccoE, emissiveIntensity: 0 }),
    concrete: new THREE.MeshLambertMaterial({ map: TEX.concrete, vertexColors: true }),
    roof: new THREE.MeshLambertMaterial({ map: TEX.roof, vertexColors: true }),
    asphalt: new THREE.MeshLambertMaterial({ map: TEX.asphalt, vertexColors: true }),
    sidewalk: new THREE.MeshLambertMaterial({ map: TEX.sidewalk, vertexColors: true }),
    grass: new THREE.MeshLambertMaterial({ map: TEX.grass, vertexColors: true }),
    dirt: new THREE.MeshLambertMaterial({ map: TEX.dirt, vertexColors: true }),
    paint: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  MAT.glow.push(mats.tower, mats.glass, mats.brick, mats.stucco);
  const mb = {}; for (const k in mats) mb[k] = new MB(); shopGlass = new MB(); awnUnder = new MB();
  const props = new MB(), signs = [];
  const EX = WORLDX + 60, EZ = WORLDZ + 60;

  // ---- ground: one road slab under everything (not under the river)
  const rv = MAP.river, rz1 = rv ? roadZ(1) - ROAD / 2 - 2 : -EZ, rx1 = rv ? roadX(rv.cols) - ROAD / 2 - 2 : -EX;
  mb.asphalt.flat(-EX, rz1, EX, EZ, 0, '#ffffff', 8);
  if (rv) { mb.asphalt.flat(rx1, -EZ, EX, rz1, 0, '#ffffff', 8); buildRiver(-EX, -EZ, rx1, rz1, props, scene); }

  // ---- roads: dashed centre lines on every stretch, crosswalks where a road meets a corner, paving on the walking street
  for (const sg of allSegs()) {
    if (sg.kind === 'walk') { walkStreet(sg, mb, props); continue; }
    if (sg.t === 'v') { const a = blkMinZ(sg.j) + 3, b = a + BLK - 6; for (let q = a; q < b; q += 4) mb.paint.flat(sg.x0 - 0.08, q, sg.x0 + 0.08, q + 2, 0.02, '#f0c838'); }
    else { const a = blkMinX(sg.i) + 3, b = a + BLK - 6; for (let q = a; q < b; q += 4) mb.paint.flat(q, sg.z0 - 0.08, q + 2, sg.z0 + 0.08, 0.02, '#f0c838'); }
  }
  for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) {
    if (!isCorner(i, j)) continue;
    const cx = roadX(i), cz = roadZ(j), o = ROAD / 2 + 0.3;
    for (let k = -2; k <= 2; k++) for (const q of [-1, 1]) {
      if (hasRoad(i, j, q < 0 ? 3 : 1)) mb.paint.flat(cx + k * 1.3 - 0.35, cz + q * o - 0.9, cx + k * 1.3 + 0.35, cz + q * o + 0.9, 0.021, '#e6e4dc');
      if (hasRoad(i, j, q < 0 ? 2 : 0)) mb.paint.flat(cx + q * o - 0.9, cz + k * 1.3 - 0.35, cx + q * o + 0.9, cz + k * 1.3 + 0.35, 0.021, '#e6e4dc');
    }
  }

  // ---- blocks
  const lampAt = (x, z) => { props.post(x, 0.12, z, 0.5, 0.17, 0.13, '#2e3034', 6); props.post(x, 0.5, z, 5.12, 0.08, 0.055, '#2e3034', 6); CITY.lamps.push([x, z]); addCol(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 5, false, true); };
  for (const B of MAP.blocks) {
    const { x0, z0, x1, z1, spot: sp, fill } = B, [bx, bz] = B.b, hood = hoodOf(bx, bz), down = hood === 'down';
    const ix0 = x0 + WALK, iz0 = z0 + WALK, ix1 = x1 - WALK, iz1 = z1 - WALK;
    // sidewalk loop for pedestrians
    const i2 = 1.8;
    CITY.loops.push([[x0 + i2, z0 + i2], [x1 - i2, z0 + i2], [x1 - i2, z1 - i2], [x0 + i2, z1 - i2]]);
    // street lamps at the corners (and halfway along the big blocks)
    for (const lx of B.w > 1 ? [x0 + 1, (x0 + x1) / 2 + 9, x1 - 1] : [x0 + 1, x1 - 1]) { lampAt(lx, z0 + 1); lampAt(lx, z1 - 1); }
    if (B.h > 1) { lampAt(x0 + 1, (z0 + z1) / 2 + 9); lampAt(x1 - 1, (z0 + z1) / 2 + 9); }
    if (sp === 'mall') { buildMall(B, mb, props, signs, lampAt); continue; }
    // sidewalk slab (raised) + inner ground
    mb.sidewalk.box(x0, 0, z0, x1, 0.12, z1, '#ffffff', 4, 'nsewt');
    const green = fill === 'park' || fill === 'grove' || hood === 'hills', lawn = fill === 'houses';
    if (green || lawn) mb.grass.flat(ix0, iz0, ix1, iz1, 0.125, hood === 'hills' ? '#c8e0b0' : lawn ? '#dfe0a8' : '#ffffff', 6);
    else if (down) mb.concrete.flat(ix0, iz0, ix1, iz1, 0.125, '#d0d0cc', 6);
    else if (hood === 'docks') mb.concrete.flat(ix0, iz0, ix1, iz1, 0.125, '#a8a8a0', 6);
    else mb.dirt.flat(ix0, iz0, ix1, iz1, 0.125, '#ffffff', 6);
    // palms along the sidewalk, except in Hunter Park
    if (hood !== 'docks' && fill !== 'mountain') for (const k of [0.2, 0.8]) { palm(props, x0 + (x1 - x0) * k, z0 + 0.8); palm(props, x0 + (x1 - x0) * k, z1 - 0.8); }
    if (fill === 'park') { buildPark(ix0, iz0, ix1, iz1, props); continue; }
    if (fill === 'grove') { buildGrove(ix0, iz0, ix1, iz1, props); continue; }
    if (fill === 'houses') { buildHouses(ix0, iz0, ix1, iz1, mb, props); continue; }
    if (fill === 'mountain') { buildMountain(ix0, iz0, ix1, iz1, props); continue; }
    if (fill === 'hotel') { buildHotel(ix0, iz0, ix1, iz1, mb, props, signs); continue; }
    if (fill === 'rail') { buildRail(ix0, iz0, ix1, iz1, mb, props); continue; }
    const lots = sp ? buildSpecial(sp, bx, bz, ix0, iz0, ix1, iz1, mb, signs) : splitLots(ix0, iz0, ix1, iz1, 2, fill === 'hillhomes');
    if (sp === 'golf') { buildGolf(lots.flatMap(L => L.x1 - L.x0 > 60 ? splitLots(L.x0, L.z0, L.x1, L.z1, 2, true) : [L]), props); continue; }
    // no gaps next to the walking street, so cars can't cut through a lot onto it
    const full = MAP.walk.some(([i, j]) => j === bz && (i === bx || i === bx + 1));
    for (const L of lots) {
      if (hood === 'docks') { dockLot(L, mb, props, !sp, fill === 'yard'); continue; }
      if (hood === 'hills') { hillsLot(L, mb, props, !sp, fill === 'hillhomes' ? B : null); continue; }
      if (down) {
        if (Math.random() < 0.12 && !sp && !full) continue;           // a small plaza
        const apt = fill === 'apartments', h = apt ? rand(12, 20) : rand(16, 58), glass = Math.random() < 0.4;
        building(mb[apt ? 'brick' : glass ? 'glass' : 'tower'], mb.roof, L, h, pick(['#ffffff', '#e8e4dc', '#d8dce4', '#f0e8d8', '#c8ccd0']), 4);
      } else {
        const h = rand(5, 13), brick = Math.random() < 0.6;
        const tint = brick ? pick(['#ffffff', '#e0d0c8', '#d0c0b8', '#f0e0d0']) : pick(['#ffffff', '#e8e0c8', '#d8e0d0', '#e8d0c0', '#c8d0d8']);
        building(mb[brick ? 'brick' : 'stucco'], mb.roof, L, h, tint, 4);
      }
    }
  }

  // ---- past the edges (fog hides the end): more city north, dry hills east and west, the freeway south
  for (let s = -WORLDX - 10; s < WORLDX + 40; s += 24) {
    if (!rv || s > rx1 + 2) building(Math.random() < 0.5 ? mb.tower : mb.stucco, mb.roof, { x0: s, z0: -WORLDZ - 26, x1: s + 22, z1: -WORLDZ - 2 }, hoodAt(s + 11, -HALFZ) === 'docks' ? rand(7, 13) : rand(10, 34), '#c8c8c8', 4);
    building(Math.random() < 0.3 ? mb.tower : mb.stucco, mb.roof, { x0: s, z0: WORLDZ + 32, x1: s + 22, z1: WORLDZ + 54 }, rand(6, 20), '#c8c0b4', 4);
  }
  hills(props, -WORLDX - 58, rz1, -WORLDX - 2, WORLDZ + 60, 15); hills(props, WORLDX + 58, -WORLDZ - 60, WORLDX + 2, WORLDZ + 60, 20);
  if (MAP.freeway) buildFreeway(MAP.freeway, mb, props, signs);

  // lamp heads (glow at night)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x8a8a80 }); MAT.lamps.push(lampMat);
  const lb = new MB();
  for (const [lx, lz] of CITY.lamps) { lb.ball(lx, 5.28, lz, 0.24, 0.24, 0.24, '#ffffff', 1); props.post(lx, 5.42, lz, 5.56, 0.2, 0.03, '#2e3034', 6); }
  scene.add(new THREE.Mesh(lb.geo(), lampMat));
  // pools of light under the street lamps (night only)
  const pc = document.createElement('canvas'); pc.width = pc.height = 64; const pg = pc.getContext('2d');
  const rg = pg.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,230,160,.55)'); rg.addColorStop(1, 'rgba(255,230,160,0)'); pg.fillStyle = rg; pg.fillRect(0, 0, 64, 64);
  const poolGeo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
  CITY.lamps.forEach(([lx, lz], i) => { const r = 7, y = 0.16; pos.push(lx - r, y, lz - r, lx + r, y, lz - r, lx + r, y, lz + r, lx - r, y, lz + r); uv.push(0, 0, 1, 0, 1, 1, 0, 1); const b = i * 4; idx.push(b, b + 2, b + 1, b, b + 3, b + 2); });
  poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); poolGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); poolGeo.setIndex(idx);
  const pools = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: own(new THREE.CanvasTexture(pc)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pools.visible = !!G.night; MAT.pools.push(pools); scene.add(pools);

  const FLAT = { asphalt: 1, sidewalk: 1, grass: 1, dirt: 1, paint: 1 };   // the ground gets shadows but doesn't throw any
  const put = (b, mat, flat) => { for (const g of b.tiles(88)) { const m = casts(new THREE.Mesh(g, mat)); m.castShadow = !flat; m.matrixAutoUpdate = false; scene.add(m); } };
  for (const k in mb) if (!mb[k].empty) put(mb[k], mats[k], FLAT[k]);
  const sg = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xb07c40, emissiveIntensity: 0 }); MAT.glow.push(sg); if (!shopGlass.empty) put(shopGlass, sg, true);
  if (!awnUnder.empty) put(awnUnder, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));   // shop windows
  buildStreetSigns(props, scene);
  if (!props.empty) put(props, VC);
  buildAtms(scene);
  for (const q of signs) { if (q.material.isMeshLambertMaterial) casts(q); scene.add(q); }

  buildParking();
  for (const [bx, bz] of MAP.buyers) { const hood = hoodOf(bx, bz); CITY.buyers.push({ x: blkMinX(bx) + 2.2, z: blkMinZ(bz) + 2.2, hood, down: hood === 'down' }); }
  CITY.mats = {}; for (const k in had) CITY.mats[k] = (MAT[k] || []).filter(m => !had[k].includes(m));
  building_ = false;
  return CITY;
}
const own = t => { t.userData = Object.assign(t.userData || {}, { own: true }); return t; };   // a texture only this city uses

// ---------------------------------------------------------------- Riverside's pieces
// a fan palm
function palm(b, x, z) {
  const h = rand(6, 9), lx = rand(-0.35, 0.35), lz = rand(-0.35, 0.35), X = x + lx, Z = z + lz, n = 10, turn = rand(0, 1);
  b.post(x, 0.12, z, 0.7, 0.25, 0.17, '#7d654a', 7); b.post(x, 0.7, z, h, 0.17, 0.11, '#8d7556', 7, lx, lz); addCol(x - 0.16, z - 0.16, x + 0.16, z + 0.16, 6, false, true);
  b.post(X, h - 1.15, Z, h - 0.1, 0.22, 0.42, '#a08a58', 7);   // the skirt of dry leaves
  for (let k = 0; k < n; k++) {   // leaves: up, out, then drooping. Seen from both sides
    const a = (k + turn) / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), up = k % 2, len = rand(1.75, 2.3), c = new THREE.Color(pick(['#4f8034', '#5a8c3a', '#46742e'])), d = c.clone().multiplyScalar(0.7);
    const P = up ? [[0.1, 0, 0.1], [0.45, 0.62, 0.34], [0.8, 0.6, 0.26], [1, 0.2, 0.03]] : [[0.1, -0.05, 0.1], [0.45, 0.2, 0.36], [0.8, -0.25, 0.26], [0.97, -0.85, 0.03]];
    for (let q = 0; q < 3; q++) { const [r0, y0, w0] = P[q], [r1, y1, w1] = P[q + 1], at = (r, y, w) => [X + ca * r * len - sa * w, h + y, Z + sa * r * len + ca * w], A = at(r0, y0, -w0), B = at(r0, y0, w0), C = at(r1, y1, w1), D = at(r1, y1, -w1), N = [ca * 0.3, 0.9, sa * 0.3]; b.quad(B, A, D, C, N, [0, 0, 1, 1], c); b.quad(A, B, C, D, N.map(v => -v), [0, 0, 1, 1], d); }
  }
  b.ball(X, h + 0.05, Z, 0.3, 0.3, 0.3, '#6a8a3a', 0);
}
// a gable roof: the ridge runs along x (alongX) or z
function gable(b, x0, z0, x1, z1, y, h, color, alongX) {
  const c = new THREE.Color(color), d = c.clone().multiplyScalar(0.8), uv = [0, 0, 1, 1];
  if (alongX) {
    const m = (z0 + z1) / 2;
    b.quad([x0, y, z1], [x1, y, z1], [x1, y + h, m], [x0, y + h, m], [0, 0.8, 0.6], uv, c); b.quad([x1, y, z0], [x0, y, z0], [x0, y + h, m], [x1, y + h, m], [0, 0.8, -0.6], uv, c);
    b.quad([x1, y, z1], [x1, y, z0], [x1, y + h, m], [x1, y + h, m], [1, 0, 0], uv, d); b.quad([x0, y, z0], [x0, y, z1], [x0, y + h, m], [x0, y + h, m], [-1, 0, 0], uv, d);
  } else {
    const m = (x0 + x1) / 2;
    b.quad([x1, y, z1], [x1, y, z0], [m, y + h, z0], [m, y + h, z1], [0.6, 0.8, 0], uv, c); b.quad([x0, y, z0], [x0, y, z1], [m, y + h, z1], [m, y + h, z0], [-0.6, 0.8, 0], uv, c);
    b.quad([x0, y, z1], [x1, y, z1], [m, y + h, z1], [m, y + h, z1], [0, 0, 1], uv, d); b.quad([x1, y, z0], [x0, y, z0], [m, y + h, z0], [m, y + h, z0], [0, 0, -1], uv, d);
  }
}
// walls with a window texture: always a whole number of floors and windows, so none get cut off. even = no window in the middle (that's the door)
function walls(b, L, h, tint, even) {
  const c = new THREE.Color(tint), rows = Math.max(1, Math.round(h / 4)), { x0, z0, x1, z1 } = L, n = d => { const k = Math.max(1, Math.round(d / 4)); return even ? Math.max(2, Math.round(d / 8) * 2) : k; };
  const f = (a, q, w, nrm) => { const u = irand(0, 3), v = irand(0, 3); b.quad([a[0], 0, a[1]], [q[0], 0, q[1]], [q[0], h, q[1]], [a[0], h, a[1]], nrm, [u, v, u + n(w), v + rows], c); };
  f([x0, z1], [x1, z1], x1 - x0, [0, 0, 1]); f([x1, z0], [x0, z0], x1 - x0, [0, 0, -1]); f([x1, z1], [x1, z0], z1 - z0, [1, 0, 0]); f([x0, z0], [x0, z1], z1 - z0, [-1, 0, 0]);
}
let awnUnder = null;    // the undersides of awnings: they throw shadows but aren't drawn, so a camera right under one sees past it
let shopGlass = null;   // the shop windows of the city being built (lit at night)
// a door with a frame, a step, panels and a knob
function frontDoor(b, F, w, h, color, lite = '#9cc0d8') {
  const c = new THREE.Color(color), d = c.clone().multiplyScalar(0.72);
  F.box(b, -w - 0.16, 0.12, w + 0.16, h + 0.16, 0, 0.07, '#efe8da'); F.box(b, -w, 0.14, w, h, 0.06, 0.1, c); F.box(b, -w - 0.3, 0.12, w + 0.3, 0.2, 0, 0.62, '#b8b0a2');
  for (const s of [-1, 1]) F.rect(b, s * w * 0.5 - w * 0.36, 0.35, s * w * 0.5 + w * 0.36, h * 0.45, d, 0.106);
  F.rect(b, -w * 0.78, h * 0.56, w * 0.78, h * 0.9, lite, 0.106); F.box(b, -0.02, h * 0.56, 0.02, h * 0.9, 0.1, 0.115, c); F.box(b, w * 0.72, h * 0.46, w * 0.72 + 0.07, h * 0.5, 0.1, 0.16, '#e8c860');
}
// a shop's ground floor: big windows, a glass door, a low wall, and a striped awning for the small ones
function storefront(b, F, W, wall, trim, awn) {
  const top = 2.75, dw = 0.85, w0 = dw + 0.45, w1 = W - 0.35, tc = '#efe9dc';
  F.box(b, -W, 0.12, W, top + 0.3, 0, 0.05, wall); F.box(b, -W, 0.12, W, 0.55, 0.05, 0.1, new THREE.Color(wall).multiplyScalar(0.62)); F.box(b, -W - 0.06, top + 0.22, W + 0.06, top + 0.36, 0, 0.16, tc);
  const win = (u0, u1) => {
    F.box(b, u0 - 0.1, 0.6, u1 + 0.1, top, 0.05, 0.1, trim); F.rect(shopGlass, u0, 0.7, u1, top - 0.1, '#6f96ac', 0.106);
    const g = (top - 0.8), q = (a, e) => shopGlass.quad(F.P(u0 + (u1 - u0) * a, 0.7, 0.112), F.P(u0 + (u1 - u0) * e, 0.7, 0.112), F.P(Math.min(u1, u0 + (u1 - u0) * e + g * 0.5), top - 0.1, 0.112), F.P(Math.min(u1, u0 + (u1 - u0) * a + g * 0.5), top - 0.1, 0.112), F.N, [0, 0, 1, 1], new THREE.Color('#a9c6d4')); q(0.12, 0.24); q(0.3, 0.34);
    const n = Math.max(1, Math.round((u1 - u0) / 1.9)); for (let k = 1; k < n; k++) { const u = u0 + (u1 - u0) * k / n; F.box(b, u - 0.035, 0.7, u + 0.035, top - 0.1, 0.1, 0.13, trim); }
  };
  if (w1 - w0 > 0.8) { win(w0, w1); win(-w1, -w0); }
  F.box(b, -dw - 0.1, 0.12, dw + 0.1, top, 0.05, 0.12, trim); F.rect(shopGlass, -dw, 0.2, dw, top - 0.45, '#5f8498', 0.126); F.rect(shopGlass, -dw, top - 0.36, dw, top - 0.1, '#7fa4b8', 0.126); F.box(b, -0.03, 0.2, 0.03, top - 0.45, 0.12, 0.14, trim);
  for (const s of [-1, 1]) F.box(b, s * 0.13 - 0.02, 0.95, s * 0.13 + 0.02, 1.5, 0.14, 0.2, '#d8dce0');
  F.box(b, -dw - 0.3, 0.12, dw + 0.3, 0.17, 0, 0.5, '#8a847a');
  if (awn) {
    const n = Math.max(6, Math.round(W * 2 / 0.7)), a = new THREE.Color(awn), e = new THREE.Color('#f6f1e4'), y0 = top + 0.28, y1 = top - 0.12, D = 1.05;
    for (let k = 0; k < n; k++) { const u0 = -W + 2 * W * k / n, u1 = -W + 2 * W * (k + 1) / n, c = k % 2 ? e : a, up = [F.N[0] * 0.35, 0.94, F.N[2] * 0.35]; b.quad(F.P(u0, y1, D), F.P(u1, y1, D), F.P(u1, y0, 0.06), F.P(u0, y0, 0.06), up, [0, 0, 1, 1], c); awnUnder.quad(F.P(u1, y1, D), F.P(u0, y1, D), F.P(u0, y0, 0.06), F.P(u1, y0, 0.06), up.map(q => -q), [0, 0, 1, 1], c); b.quad(F.P(u0, y1 - 0.22, D), F.P(u1, y1 - 0.22, D), F.P(u1, y1, D), F.P(u0, y1, D), F.N, [0, 0, 1, 1], c); }
  }
}
// a roll-up door
function rollup(b, F, w, h) { F.box(b, -w - 0.18, 0.12, w + 0.18, h + 0.2, 0, 0.08, '#d8d2c6'); const n = Math.round(h / 0.34); for (let k = 0; k < n; k++) { const y = 0.14 + (h - 0.14) * k / n, e = 0.14 + (h - 0.14) * (k + 1) / n; F.rect(b, -w, y, w, e - 0.05, k % 2 ? '#8e949a' : '#9aa0a6', 0.11); F.rect(b, -w, e - 0.05, w, e, '#5c6268', 0.1); } F.box(b, -0.25, 0.3, 0.25, 0.38, 0.1, 0.17, '#2a2c30'); }
// a tree: a trunk and a few lumps of leaves
function tree(b, x, z, h, r, green) {
  const g = new THREE.Color(green || pick(['#4f7a34', '#5a8438', '#456e30', '#648a3c'])), lean = rand(-0.2, 0.2);
  b.post(x, 0.1, z, h, 0.19, 0.1, '#6a4c32', 6, lean, lean * 0.6); b.ball(x + lean, h + r * 0.45, z + lean * 0.6, r, r * 0.85, r, g, 1, 0.22);
  for (let k = 0; k < 2; k++) { const a = rand(0, 6.28); b.ball(x + Math.cos(a) * r * 0.6, h + r * rand(0.1, 0.4), z + Math.sin(a) * r * 0.6, r * 0.62, r * 0.5, r * 0.62, g, 0, 0.25); }
  b.ball(x + lean + rand(-0.3, 0.3), h + r * 1.05, z + rand(-0.3, 0.3), r * 0.62, r * 0.55, r * 0.62, g, 0, 0.2);
}
// eight small houses around a block, yards in the middle
function buildHouses(x0, z0, x1, z1, mb, props) {
  const lots = splitLots(x0, z0, x1, z1, 3, true);
  lots.forEach((L, n) => {
    const col = Math.floor(n / 3), row = n % 3;
    if (col === 1 && row === 1) { props.box(L.x0 + 3, 0.13, L.z0 + 4, L.x1 - 3, 0.16, L.z1 - 4, '#4ab8e8'); return; }   // somebody's pool
    const side = row === 0 ? 'n' : row === 2 ? 's' : col === 0 ? 'w' : 'e', ns = side === 'n' || side === 's';
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, w = ns ? 10 : 7.5, d = ns ? 7.5 : 10;
    const ox = side === 'e' ? -1 : side === 'w' ? 1 : 0, oz = side === 's' ? -1 : side === 'n' ? 1 : 0, hx = cx + ox, hz = cz + oz;
    const H = { x0: hx - w / 2, z0: hz - d / 2, x1: hx + w / 2, z1: hz + d / 2 };
    const tint = pick(['#ffffff', '#f4e4c8', '#e8d0c0', '#d8e0d0', '#f0d8b0', '#d0dce8']);
    walls(mb.stucco, H, 3.6, tint, true); addCol(H.x0, H.z0, H.x1, H.z1, 5);
    gable(props, H.x0 - 0.5, H.z0 - 0.5, H.x1 + 0.5, H.z1 + 0.5, 3.6, 1.9, pick(['#9a5a3a', '#7a4a38', '#6a6660', '#a86a48']), ns);
    // front door, driveway
    const nx = -ox, nz = -oz, fx = hx + nx * (w / 2 + 0.03), fz = hz + nz * (d / 2 + 0.03), px = ns ? 1 : 0, pz = ns ? 0 : 1;
    frontDoor(props, face(hx + nx * w / 2, hz + nz * d / 2, [nx, nz]), 0.5, 2.3, pick(['#7a3a28', '#3a6278', '#4a7048', '#e8e0d0', '#b8482e', '#2e4a6a']));
    CITY.porches.push({ x: fx + nx * 1.1, z: fz + nz * 1.1, sx: nx ? (nx < 0 ? x0 - WALK - 2.6 : x1 + WALK + 2.6) : fx, sz: nz ? (nz < 0 ? z0 - WALK - 2.6 : z1 + WALK + 2.6) : fz, block: x0 + ',' + z0 });
    const ex = side === 'e' ? x1 : side === 'w' ? x0 : 0, ez = side === 's' ? z1 : side === 'n' ? z0 : 0;
    if (ns) props.box(hx + 2, 0.126, Math.min(fz, ez), hx + 4.6, 0.15, Math.max(fz, ez), '#a8a49a'); else props.box(Math.min(fx, ex), 0.126, hz + 2, Math.max(fx, ex), 0.15, hz + 4.6, '#a8a49a');
  });
}
// rows of orange trees
function buildGrove(x0, z0, x1, z1, props) {
  for (let x = x0 + 4; x < x1 - 2; x += 6.6) for (let z = z0 + 4; z < z1 - 2; z += 6.6) {
    props.post(x, 0.12, z, 1.3, 0.17, 0.12, '#6a4c32', 5); props.ball(x, 2.1, z, 1.6, 1.35, 1.6, pick(['#3f6e2c', '#477830', '#3a6628']), 1, 0.16);
    for (let k = 0; k < 7; k++) { const a = rand(0, 6.28), e = rand(-0.5, 0.6), c = Math.cos(e); props.ball(x + Math.cos(a) * 1.58 * c, 2.1 + Math.sin(e) * 1.35, z + Math.sin(a) * 1.58 * c, 0.15, 0.15, 0.15, '#f89020', 0); }
    addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4);
  }
}
// dry grass hills past the edge of town: high at the far side (xa), down to the ground at xb. flip = the high side is z0 instead
function hills(b, xa, z0, xb, z1, top, flip) {
  const A = flip ? z0 : xa, B = flip ? z1 : xb, S0 = flip ? Math.min(xa, xb) : z0, S1 = flip ? Math.max(xa, xb) : z1, nu = 5, nv = Math.ceil((S1 - S0) / 13), sd = rand(0, 9), cols = ['#c2a868', '#b89c5e', '#cbb274', '#a8965a', '#b0a060'].map(c => new THREE.Color(c));
  const P = (i, j) => { const u = i / nu, v = S0 + (S1 - S0) * j / nv, k = 1 - u, y = k === 0 ? -0.6 : k * top * (0.72 + 0.3 * Math.sin(v * 0.05 + sd) + 0.2 * Math.sin(v * 0.13 + sd * 2 + i)) + ((i * 7 + j * 13) % 5) * 0.35, w = A + (B - A) * u; return flip ? [v, y - 0.5, w] : [w, y, v]; };
  const tri = (p, q, r) => { const U = q.map((x, i) => x - p[i]), V = r.map((x, i) => x - p[i]), n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...n) || 1, c = pick(cols); if (n[1] >= 0) b.quad(p, q, r, r, n.map(x => x / l), [0, 0, 1, 1], c); else b.quad(r, q, p, p, n.map(x => -x / l), [0, 0, 1, 1], c); };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = P(i, j), c = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1); if ((i + j) % 2) { tri(a, c, d); tri(a, d, e); } else { tri(a, c, e); tri(c, d, e); } }
  for (let k = 0; k < (S1 - S0) / 9; k++) { const u = rand(0.15, 0.85), v = rand(S0, S1), y = (1 - u) * top * 0.72, w = A + (B - A) * u, q = rand(0.8, 2); b.ball(flip ? v : w, y, flip ? w : v, q, q, q, pick(['#7a8a48', '#6a7c40', '#88944e']), 0, 0.3); }
}
// MT. RUBIDOUX: a bare rocky hill (scenery)
function buildMountain(x0, z0, x1, z1, props) {
  const nx = 14, nz = 34, P = [], cols = ['#a8906a', '#9c8460', '#b49c76', '#927a58', '#bca680'].map(c => new THREE.Color(c)), brush = new THREE.Color('#66703e');
  // one long ridge with a rounded top, broken up into rock faces
  for (let i = 0; i <= nx; i++) { P[i] = []; for (let j = 0; j <= nz; j++) {
    const u = i / nx * 2 - 1, v = j / nz * 2 - 1, edge = Math.max(Math.abs(u), Math.abs(v)) >= 0.999;
    const f = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.1)), 0.9) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 2.6)), 0.8);
    const y = edge ? 0.1 : Math.max(1, f * (27 + 5 * Math.sin(v * 5 + 1) + 3 * Math.sin(u * 4)) + rand(-1.6, 1.6));
    P[i][j] = [x0 + (x1 - x0) * i / nx + (edge ? 0 : rand(-0.9, 0.9)), y, z0 + (z1 - z0) * j / nz + (edge ? 0 : rand(-0.9, 0.9))];
  } }
  const tri = (a, b, c) => {
    const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...n) || 1;
    props.quad(a, b, c, c, n.map(q => q / l), [0, 0, 1, 1], n[1] / l > 0.72 && Math.random() < 0.4 ? brush : pick(cols));
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = P[i][j + 1], b = P[i + 1][j + 1], c = P[i + 1][j], d = P[i][j]; if ((i + j) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); } }
  for (let k = 0; k < 60; k++) { const q = P[irand(1, nx - 1)][irand(1, nz - 1)], r = rand(0.4, 1.5); props.ball(q[0], q[1], q[2], r * 1.2, r, r * 1.2, pick(['#b8a688', '#a89878', '#c4b294', '#76864a']), 0, 0.35); }
  addCol(x0, z0, x1, z1, 20);
}
// ---- Mission-style parts, for the hotel
// A flat face of a building you can cut arches into. (x, z) = the middle of its foot, n = which way it faces [nx, nz].
// Points are given as (u = along the wall, left to right from outside; y = up; d = out from the wall).
function face(x, z, n) {
  const r = [n[1], -n[0]], P = (u, y, d = 0) => [x + r[0] * u + n[0] * d, y, z + r[1] * u + n[1] * d], N = [n[0], 0, n[1]], col = {};
  const C = c => c instanceof THREE.Color ? c : (col[c] = col[c] || new THREE.Color(c)), UV = [0, 0, 1, 1];
  const F = {
    P, N, rect: (b, u0, y0, u1, y1, c, d = 0) => b.quad(P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d), N, UV, C(c)),
    // a box standing out from the wall
    box: (b, u0, y0, u1, y1, d0, d1, c) => { const p = P(u0, 0, d0), q = P(u1, 0, d1); b.box(Math.min(p[0], q[0]), y0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y1, Math.max(p[2], q[2]), c); },
    // wall from u0-u1, y0-y1 with a round-topped hole: middle c, half width w, straight part up to ys. deep = wall thickness shown inside
    hole: (b, u0, y0, u1, y1, c, w, ys, wall, inside, deep, d = 0) => {
      F.rect(b, u0, y0, c - w, y1, wall, d); F.rect(b, c + w, y0, u1, y1, wall, d);
      const K = 8, arc = k => { const t = Math.PI * (1 - k / K); return [c + Math.cos(t) * w, ys + Math.sin(t) * w]; };
      for (let k = 0; k < K; k++) { const [a0, h0] = arc(k), [a1, h1] = arc(k + 1); b.quad(P(a0, h0, d), P(a1, h1, d), P(a1, y1, d), P(a0, y1, d), N, UV, C(wall)); const m = (k + 0.5) / K * Math.PI; b.quad(P(a0, h0, d - deep), P(a1, h1, d - deep), P(a1, h1, d), P(a0, h0, d), [r[0] * Math.cos(m), -Math.sin(m), r[1] * Math.cos(m)], UV, C(inside)); }
      b.quad(P(c - w, y0, d), P(c - w, y0, d - deep), P(c - w, ys, d - deep), P(c - w, ys, d), [r[0], 0, r[1]], UV, C(inside));
      b.quad(P(c + w, y0, d - deep), P(c + w, y0, d), P(c + w, ys, d), P(c + w, ys, d - deep), [-r[0], 0, -r[1]], UV, C(inside));
    },
    // a round-topped pane (window, door), a little in front of the wall
    pane: (b, c, w, y0, ys, colr, d) => { F.rect(b, c - w, y0, c + w, ys, colr, d); for (let k = 0; k < 6; k++) { const t0 = Math.PI * (1 - k / 6), t1 = Math.PI * (1 - (k + 1) / 6); b.quad(P(c, ys, d), P(c + Math.cos(t1) * w, ys + Math.sin(t1) * w, d), P(c + Math.cos(t0) * w, ys + Math.sin(t0) * w, d), P(c + Math.cos(t0) * w, ys + Math.sin(t0) * w, d), N, UV, C(colr)); } },
    // wall up to a curved top line: top(t), t = -1..1
    curve: (b, c, w, y0, top, thick, wall, cap) => { const K = 28; for (let k = 0; k < K; k++) { const t0 = k / K * 2 - 1, t1 = (k + 1) / K * 2 - 1, h0 = top(t0), h1 = top(t1), a0 = c + t0 * w, a1 = c + t1 * w; b.quad(P(a0, y0), P(a1, y0), P(a1, h1), P(a0, h0), N, UV, C(wall)); b.quad(P(a0, h0, 0.18), P(a1, h1, 0.18), P(a1, h1, -thick - 0.18), P(a0, h0, -thick - 0.18), [0, 1, 0], UV, C(cap)); b.quad(P(a0, h0 - 0.35, 0.18), P(a1, h1 - 0.35, 0.18), P(a1, h1, 0.18), P(a0, h0, 0.18), N, UV, C(cap)); } },
  };
  return F;
}
// something round: rings of [radius, height] turned around (x, z)
function turned(b, x, z, prof, color, K = 12, color2 = null) {
  const A = new THREE.Color(color), B = color2 ? new THREE.Color(color2) : A, p = (r, y, k) => [x + Math.sin(k / K * Math.PI * 2) * r, y, z + Math.cos(k / K * Math.PI * 2) * r];
  for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < K; k++) { const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], m = (k + 0.5) / K * Math.PI * 2, l = Math.hypot(y1 - y0, r0 - r1) || 1, e = (y1 - y0) / l; b.quad(p(r0, y0, k), p(r0, y0, k + 1), p(r1, y1, k + 1), p(r1, y1, k), [Math.sin(m) * e, (r0 - r1) / l, Math.cos(m) * e], [0, 0, 1, 1], (i + k) % 2 ? B : A); }
}
function bell(b, x, y, z, q) {   // hangs from y
  turned(b, x, z, [[0.62 * q, y - 1.3 * q], [0.5 * q, y - 1.1 * q], [0.38 * q, y - 0.6 * q], [0.3 * q, y - 0.25 * q], [0.02, y - 0.1 * q]], '#c89a3a', 10);
  b.box(x - 0.07 * q, y - 1.5 * q, z - 0.07 * q, x + 0.07 * q, y - 1.1 * q, z + 0.07 * q, '#5a4420');
}
// a clay tile roof: a gable in alternating strips
function tileRoof(b, x0, z0, x1, z1, y, h, alongX) {
  const n = Math.round((alongX ? x1 - x0 : z1 - z0) / 0.9), c = ['#b4552f', '#9c4526'];
  for (let k = 0; k < n; k++) { const a = k / n, e = (k + 1) / n; if (alongX) gable(b, x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * e, z1, y, h, c[k % 2], true); else gable(b, x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * e, y, h, c[k % 2], false); }
}
// THE HOTEL: modeled on the big Mission Revival hotel downtown. Arcades on the two street fronts, a bell wall over the gate on
// Mission Inn Ave with the courtyard behind it, a bell tower with a dome on the corner, clay tile roofs
function buildHotel(x0, z0, x1, z1, mb, props, signs) {
  const W = '#f2dfb8', W2 = '#e2c894', IN = '#c9ac78', TRIM = '#a8502e', DARK = '#33241a', b = props, lit = new MB(), unlit = new MB(), cx = (x0 + x1) / 2;
  const pane = (F, c, w, y0, ys, d = 0.05) => { F.pane(b, c, w + 0.22, y0 - 0.2, ys, W2, d); F.pane(Math.random() < 0.55 ? lit : unlit, c, w, y0, ys, '#ffffff', d + 0.03); };
  // one street front: an arcade you can see into, two floors of arched windows, a cornice
  const front = (x, z, n, len, H, door) => {
    const F = face(x, z, n), bays = Math.round(len / 5), bw = len / bays;
    for (let k = 0; k < bays; k++) {
      const u0 = -len / 2 + k * bw, c = u0 + bw / 2, w = Math.min(1.75, bw / 2 - 0.45);
      F.hole(b, u0, 0.12, u0 + bw, 5.2, c, w, 2.6, W, IN, 2.2);
      if (door && k === Math.floor(bays / 2)) F.pane(b, c, 1.1, 0.12, 2.3, '#4a2a18', -2.1); else if (k % 2) F.pane(lit, c, 0.8, 1, 2.3, '#ffffff', -2.1);
      for (let y = 6.5; y + 2.4 < H; y += 3.7) pane(F, c, 0.72, y, y + 1.35);
      if (k % 2 === 0) { F.box(b, c - 1.3, 6.0, c + 1.3, 6.18, 0, 0.9, '#5a3a22'); for (let q = -1.2; q <= 1.21; q += 0.4) F.box(b, c + q - 0.04, 6.18, c + q + 0.04, 6.95, 0.8, 0.88, '#2a1e16'); F.box(b, c - 1.3, 6.95, c + 1.3, 7.03, 0.78, 0.9, '#2a1e16'); }   // little balconies
    }
    F.rect(b, -len / 2, 0.12, len / 2, 5.2, DARK, -2.2); F.rect(b, -len / 2, 5.2, len / 2, H, W);
    F.box(b, -len / 2, 5.2, len / 2, 5.5, 0, 0.22, W2); F.box(b, -len / 2, H - 0.5, len / 2, H, 0, 0.35, W2);
    return F;
  };
  const roofOver = (ax0, az0, ax1, az1, H, h, alongX) => tileRoof(b, ax0 - 0.7, az0 - 0.7, ax1 + 0.7, az1 + 0.7, H, h, alongX);
  const block = (ax0, az0, ax1, az1, H) => b.box(ax0, 0, az0, ax1, H, az1, W, 0, 'nsew');
  const d = 12, H = 13.2, g = 2.3;   // wing depth, wall height, arcade depth
  // west wing (Main St), north wing (3rd St), east wing (Lemon St) around the courtyard
  block(x0 + g, z0, x0 + d, z1 - 10, H); front(x0, (z0 + z1 - 10) / 2, [-1, 0], z1 - 10 - z0, H, true); roofOver(x0, z0, x0 + d, z1 - 10, H, 3, false);
  b.box(x0, 0, z0, x0 + g, H, z0 + 0.3, W, 0, 'nsew'); b.box(x0, 5.2, z0, x0 + g, H, z1 - 10, W, 0, 'nsb');
  block(x0 + d, z0, x1 - d, z0 + 11, 10.5); roofOver(x0 + d, z0, x1 - d, z0 + 11, 10.5, 2.6, true);
  block(x1 - d, z0, x1, z1, H); roofOver(x1 - d, z0, x1, z1, H, 3, false);
  const plain = (x, z, n, len, hh) => { const F = face(x, z, n); for (let u = -len / 2 + 2.6; u < len / 2 - 1.5; u += 4.4) for (let y = 1.6; y + 2.4 < hh; y += 3.8) pane(F, u, 0.72, y, y + 1.35); F.box(b, -len / 2, hh - 0.5, len / 2, hh, 0, 0.35, W2); };
  plain(x1, (z0 + z1) / 2, [1, 0], z1 - z0, H); plain(cx, z0, [0, -1], x1 - x0, 10.5); plain(x1 - d / 2, z1, [0, 1], d, H); plain(cx, z0 + 11, [0, 1], x1 - x0 - 2 * d, 10.5); plain(x0 + d, (z0 + z1) / 2, [1, 0], 18, H); plain(x1 - d, (z0 + z1) / 2, [-1, 0], 18, H);
  // ---- the corner tower: arches on all four sides with a bell inside, then a tiled dome
  const tx = x0 + 5, tz = z1 - 5, TH = 17, BH = 5.4;
  b.box(x0, 0, z1 - 10, x0 + 10, TH, z1, W, 0, 'nsew');
  for (const [fx, fz, n] of [[x0, tz, [-1, 0]], [tx, z1, [0, 1]], [x0 + 10, tz, [1, 0]], [tx, z1 - 10, [0, -1]]]) {
    const F = face(fx, fz, n);
    F.box(b, -5, 5.2, 5, 5.5, 0, 0.22, W2); F.box(b, -5.2, TH - 0.5, 5.2, TH, 0, 0.45, W2);
    F.pane(b, 0, 1.5, 0.12, 2.9, W2, 0.05); F.pane(b, 0, 1.2, 0.12, 2.8, '#4a2a18', 0.09); for (const u of [-2.3, 2.3]) pane(F, u, 0.7, 7, 8.5); pane(F, 0, 0.9, 11, 13);
    const G4 = face(fx - n[0] * 1, fz - n[1] * 1, n);   // the belfry sits back a little
    for (const c of [-2, 2]) G4.hole(b, c - 2, TH, c + 2, TH + BH, c, 1.15, TH + 2.7, W, IN, 0.8);
    G4.box(b, -4.2, TH + BH - 0.4, 4.2, TH + BH, 0, 0.35, W2);
    for (const u of [-4.4, 4.4]) { const q = F.P(u, 0, -0.5); turned(b, q[0], q[2], [[0.5, TH], [0.5, TH + 1.1], [0.02, TH + 2]], W2, 6); }
  }
  b.box(x0 + 1, TH, z1 - 9, x0 + 9, TH + 0.05, z1 - 1, IN); bell(b, tx, TH + BH - 0.3, tz, 1.9);
  const Y = TH + BH; b.box(x0 + 1, Y - 0.02, z1 - 9, x0 + 9, Y + 0.05, z1 - 1, W2);
  turned(b, tx, tz, [[3.7, Y], [3.7, Y + 1]], W, 16);
  turned(b, tx, tz, [[4.0, Y + 1], [3.75, Y + 2.1], [3.1, Y + 3.2], [2.1, Y + 4.1], [0.9, Y + 4.65]], '#b4552f', 16, '#d9973f');
  turned(b, tx, tz, [[0.85, Y + 4.5], [0.85, Y + 5.8]], W, 8); turned(b, tx, tz, [[1.05, Y + 5.8], [0.02, Y + 7]], '#b4552f', 8); turned(b, tx, tz, [[0.16, Y + 6.8], [0.16, Y + 7.6], [0.02, Y + 8.1]], '#e8c030', 6);
  // ---- the bell wall over the courtyard gate (Mission Inn Ave), open so you see the sky through it
  const gx0 = x0 + 10, gx1 = x1 - d, gw = gx1 - gx0, gm = (gx0 + gx1) / 2, T = 1.1;
  const top = t => { const a = Math.abs(t); return a > 0.72 ? 10.6 + 1.1 * Math.sqrt(Math.max(0, 1 - Math.pow((a - 0.72) / 0.28, 2))) : a > 0.44 ? 11.7 + 2.6 * (1 - Math.sin((a - 0.44) / 0.28 * Math.PI / 2)) : 14.3 + 3 * Math.sqrt(Math.max(0, 1 - Math.pow(a / 0.44, 2))); };
  for (const [fz, n] of [[z1, [0, 1]], [z1 - T, [0, -1]]]) {
    const F = face(gm, fz, n), h = gw / 2;
    F.hole(b, -h, 0.12, h, 6.4, 0, 3, 2.9, W, IN, T / 2);                                                  // the gate
    F.hole(b, -h, 6.4, -h / 3, 10.6, -h * 0.62, 1.15, 8.3, W, IN, T / 2); F.hole(b, -h / 3, 6.4, h / 3, 10.6, 0, 1.15, 8.3, W, IN, T / 2); F.hole(b, h / 3, 6.4, h, 10.6, h * 0.62, 1.15, 8.3, W, IN, T / 2);   // three bells
    // the curved top, with one more bell in the middle
    const K = 28; for (let k = 0; k < K; k++) { const t0 = k / K * 2 - 1, t1 = (k + 1) / K * 2 - 1, mid = Math.abs((t0 + t1) / 2 * h) < 1.15, lo = q => mid ? 13.2 + Math.sqrt(Math.max(0, 1.3225 - Math.min(1.3225, q * q))) : 10.6; const a0 = t0 * h, a1 = t1 * h; b.quad(F.P(a0, lo(a0)), F.P(a1, lo(a1)), F.P(a1, top(t1)), F.P(a0, top(t0)), [0, 0, n[1]], [0, 0, 1, 1], new THREE.Color(W)); if (mid) F.rect(b, a0, 10.6, a1, 11.5, W); }
    F.box(b, -h, 6.25, h, 6.55, 0, 0.2, W2); F.box(b, -h, 10.45, h, 10.7, 0, 0.18, W2);
    F.pane(b, -h * 0.72, 0.6, 2.6, 4, W2, 0.05); F.pane(b, h * 0.72, 0.6, 2.6, 4, W2, 0.05);
  }
  { const F = face(gm, z1, [0, 1]), h = gw / 2, K = 28, cap = new THREE.Color(TRIM); for (let k = 0; k < K; k++) { const t0 = k / K * 2 - 1, t1 = (k + 1) / K * 2 - 1, y0 = top(t0), y1 = top(t1); b.quad(F.P(t0 * h, y0, 0.25), F.P(t1 * h, y1, 0.25), F.P(t1 * h, y1, -T - 0.25), F.P(t0 * h, y0, -T - 0.25), [0, 1, 0], [0, 0, 1, 1], cap); for (const [dd, sgn] of [[0.25, 1], [-T - 0.25, -1]]) { const q = [F.P(t0 * h, y0 - 0.4, dd), F.P(t1 * h, y1 - 0.4, dd), F.P(t1 * h, y1, dd), F.P(t0 * h, y0, dd)]; if (sgn < 0) q.reverse(); b.quad(q[0], q[1], q[2], q[3], [0, 0, sgn], [0, 0, 1, 1], cap); } } }
  for (const u of [-0.62, 0, 0.62]) bell(b, gm + u * gw / 2, 9.35, z1 - T / 2, 1.15); bell(b, gm, 14.2, z1 - T / 2, 1.35);
  // the courtyard: fountain, palms, bougainvillea
  const cy = (z0 + 11 + z1) / 2;
  props.box(gx0, 0.13, z0 + 11, gx1, 0.16, z1 - T, '#b8764e');
  turned(b, gm, cy, [[2.6, 0.16], [2.6, 0.9], [2.3, 0.9]], W2, 12); turned(b, gm, cy, [[2.3, 0.8], [0.02, 0.82]], '#4a90b0', 12); turned(b, gm, cy, [[0.3, 0.8], [0.3, 2], [1.2, 2.3], [0.02, 2.35]], W2, 8);
  palm(b, gm - 5, cy + 5); palm(b, gm + 5, cy + 5); palm(b, gm - 5, cy - 4); palm(b, gm + 5, cy - 4);
  for (const [x, z, w] of [[gx0 + 0.9, z1 + 0.25, 1], [gx1 - 0.9, z1 + 0.25, 1]]) for (let k = 0; k < 16; k++) { const u = x + rand(-w, w), y = rand(0.3, 5.6), q = rand(0.18, 0.42); b.ball(u, y, z - 0.1, q * 1.15, q * 1.15, q, pick(['#d83a8a', '#e85aa2', '#4f8034', '#c02e78', '#5a8c3a']), 1, 0.3); }
  // windows: about half have a light on at night
  const wm = (m, e) => { const mat = new THREE.MeshLambertMaterial({ color: 0x3a4a58, emissive: e, emissiveIntensity: 0 }); if (e) MAT.glow.push(mat); if (!m.empty) signs.push(new THREE.Mesh(m.geo(), mat)); };
  wm(lit, 0xffc070); wm(unlit, 0x000000);
  // signs over the gate and on Main St
  const sign = (x, y, z, ry) => { const sm = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.05), new THREE.MeshBasicMaterial({ map: own(signTex('MISSION BELL HOTEL', '#5a2a1a', '#ffe0a0', 8)) })); sm.position.set(x, y, z); sm.rotation.y = ry; signs.push(sm); };
  sign(gm, 10.62, z1 + 0.22, 0); sign(x0 - 0.3, 5.9, (z0 + z1 - 10) / 2, -Math.PI / 2);
  // walls with the courtyard left open: walk in through the gate. Cars don't fit
  addCol(x0, z0, x0 + d, z1 - 10, 13); addCol(x0, z1 - 10, gx0, z1, 13); addCol(x0 + d, z0, x1 - d, z0 + 11, 13); addCol(x1 - d, z0, x1, z1, 13);
  addCol(gx0, z1 - T, gm - 2.95, z1, 13); addCol(gm + 2.95, z1 - T, gx1, z1, 13); addCol(gm - 2.95, z1 - T, gm + 2.95, z1, 1, true);
  addCol(gm - 2.5, cy - 1.6, gm + 2.5, cy + 1.6, 0.9); addCol(gm - 1.6, cy - 2.5, gm + 1.6, cy + 2.5, 0.9);   // the fountain
  CITY.court = { x0, z0, x1, z1, in0: x0 + 10, in1: x1 - d, iz0: z0 + 11, gx: gm, gz: z1, T };
}
// the hotel's courtyard has one way in. Anybody on foot headed in or out goes around to the gate first
export const inCourt = (x, z) => { const C = CITY.court; return !!C && x > C.in0 && x < C.in1 && z > C.iz0 && z < C.gz - C.T * 0.5; };
export function viaGate(x, z, tx, tz) {
  const C = CITY.court; if (!C) return [tx, tz];
  const me = inCourt(x, z), it = inCourt(tx, tz); if (me === it) return [tx, tz];
  const inside = [C.gx, C.gz - C.T - 1.2], outside = [C.gx, C.gz + 1.4], atGate = Math.abs(x - C.gx) < 2;
  if (me) return atGate && z > C.gz - C.T - 1.8 ? outside : inside;
  if (atGate && z < C.gz + 2.2 && z > C.gz - C.T - 1) return inside;
  if (z < C.gz + 0.6) { const sx = x < (C.x0 + C.x1) / 2 ? C.x0 - 1.4 : C.x1 + 1.4; return Math.abs(x - sx) < 1 || x < C.x0 - 0.5 || x > C.x1 + 0.5 ? [x < C.x0 || x > C.x1 ? x : sx, C.gz + 1.5] : [sx, z]; }   // around the corner of the building
  return outside;
}
// the rail yard: three tracks with boxcars, and a container yard along the south side
function buildRail(x0, z0, x1, z1, mb, props) {
  for (let t = 0; t < 3; t++) {
    const z = z0 + 4 + t * 6.5;
    props.box(x0, 0.125, z - 1.7, x1, 0.17, z + 1.7, '#5a5450');
    for (let x = x0 + 0.5; x < x1; x += 1.4) props.box(x, 0.17, z - 1.3, x + 0.4, 0.22, z + 1.3, '#4a3626');
    for (const q of [-0.72, 0.72]) props.box(x0, 0.22, z + q - 0.05, x1, 0.34, z + q + 0.05, '#9a9aa0');
    let x = x0 + rand(2, 16);
    while (x + 12 < x1 - 1) {
      if (Math.random() < 0.75) { const c = pick(['#7a3a2a', '#8a5a2a', '#3a4a6a', '#5a5a5e', '#3a5a3a']); props.box(x, 0.9, z - 1.4, x + 12, 4.3, z + 1.4, c); props.box(x + 4.6, 1.1, z - 1.45, x + 7.4, 3.9, z + 1.45, '#2e2a28'); props.box(x + 1, 0.3, z - 1, x + 3, 0.9, z + 1, '#1a1a1c'); props.box(x + 9, 0.3, z - 1, x + 11, 0.9, z + 1, '#1a1a1c'); addCol(x, z - 1.4, x + 12, z + 1.4, 4.3); }
      x += 12.8;
    }
  }
  dockLot({ x0: x0 + 50, z0: z0 + 23, x1, z1 }, mb, props, true, true);
  dockLot({ x0, z0: z0 + 23, x1: x0 + 44, z1 }, mb, props, false);
}
// THE MALL: a parking lot with the building at the back. The doors open later (step 2)
function buildMall(B, mb, props, signs, lampAt) {
  const { x0, z0, x1, z1 } = B, ix0 = x0 + WALK, iz0 = z0 + WALK, ix1 = x1 - WALK, iz1 = z1 - WALK, cx = (x0 + x1) / 2;
  // the sidewalk ring, with driveways cut into it
  const ring = (a0, a1, cuts, f) => { let a = a0; for (const c of cuts) { f(a, c - 5); a = c + 5; } f(a, a1); };
  ring(x0, x1, [cx - 30, cx + 30], (a, b) => mb.sidewalk.box(a, 0, z0, b, 0.12, iz0, '#ffffff', 4, 'nsewt'));
  ring(x0, x1, [], (a, b) => mb.sidewalk.box(a, 0, iz1, b, 0.12, z1, '#ffffff', 4, 'nsewt'));
  ring(iz0, iz1, [z0 + 34], (a, b) => mb.sidewalk.box(x0, 0, a, ix0, 0.12, b, '#ffffff', 4, 'nsewt'));
  ring(iz0, iz1, [z0 + 34], (a, b) => mb.sidewalk.box(ix1, 0, a, x1, 0.12, b, '#ffffff', 4, 'nsewt'));
  CITY.lots.push({ x0: ix0, z0: iz0, x1: ix1, z1: iz1 });
  // the building: two wings, a department store box at each end and a tall glass entrance
  const bz0 = iz0 + 50, bz1 = iz1 - 12, L = { x0: ix0 + 14, z0: bz0, x1: ix1 - 14, z1: bz1 };
  const wall = (x, z, x2, z2, h, tint) => { mb.concrete.box(x, 0, z, x2, h, z2, tint, 6, 'nsew'); mb.roof.box(x, h, z, x2, h + 0.01, z2, '#ffffff', 4, 't'); };
  wall(L.x0 + 18, L.z0 + 2, L.x1 - 18, L.z1 - 3, 9, '#fff6e4'); wall(L.x0, L.z0, L.x0 + 20, L.z1, 12, '#f8e2c0'); wall(L.x1 - 20, L.z0, L.x1, L.z1, 12, '#f8e2c0');
  mb.glass.box(cx - 8, 0, L.z0 - 1.5, cx + 8, 13, L.z0 + 4, '#ffffff', 4, 'nsew'); mb.roof.box(cx - 8, 13, L.z0 - 1.5, cx + 8, 13.01, L.z0 + 4, '#ffffff', 4, 't');
  props.box(cx - 9, 13, L.z0 - 2, cx + 9, 13.8, L.z0 + 4.5, '#c8602a');
  for (const [a, b] of [[L.x0, L.x0 + 20], [L.x0 + 20, L.x1 - 20], [L.x1 - 20, L.x1]]) props.box(a, 8, L.z0 - (a === L.x0 + 20 ? -1.9 : 0.1), b, 8.8, L.z0 + (a === L.x0 + 20 ? 2.1 : 0.1), '#c8602a');
  addCol(L.x0, L.z0, L.x1, L.z1, 12); addCol(cx - 8, L.z0 - 1.5, cx + 8, L.z0 + 1, 13);
  // doors + sign
  const fz = L.z0 - 1.5;
  props.box(cx - 3, 0.02, fz - 0.06, cx + 3, 3, fz, '#39505e'); for (const q of [-3, -1.5, 0, 1.5, 3]) props.box(cx + q - 0.06, 0.02, fz - 0.12, cx + q + 0.06, 3, fz - 0.05, '#d5dbe0'); props.box(cx - 3.06, 2.94, fz - 0.12, cx + 3.06, 3.08, fz - 0.05, '#d5dbe0');
  const sign = (t, w, h, x, y, z, bg, fg) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: own(signTex(t, bg, fg)) })); m.position.set(x, y, z); m.rotation.y = Math.PI; signs.push(m); return m; };
  sign('LA SIERRA FASHION CENTER', 15, 3.75, cx, 10.6, fz - 0.06, '#7a2f4c', '#ffe8c8'); CITY.mallSigns = [sign('OPEN', 3, 0.75, cx, 3.6, fz - 0.08, '#12301a', '#7dff8a'), sign('CLOSED', 3, 0.75, cx, 3.6, fz - 0.08, '#30120f', '#ff6a5a')]; CITY.mallSigns[1].visible = false;
  CITY.places.mall = { x: cx, z: fz - 2.2, a: Math.PI, door: { x: cx, z: fz }, name: 'mall', b: B.b, hood: 'flats', big: true };
  // stalls: three rows facing the aisles. Some have cars in them
  for (const [z, a] of [[iz0 + 11, 0], [iz0 + 24, Math.PI], [iz0 + 29.4, 0]]) for (let x = ix0 + 8; x < ix1 - 8; x += 3.2) {
    if (Math.abs(x - cx) < 6) continue;
    mb.paint.flat(x - 1.65, z - 2.6, x - 1.55, z + 2.6, 0.02, '#c8c8c0');
    CITY.stalls.push({ x, z, a });   // filled by the hour (world.js)
  }
  for (const x of [cx - 32, cx, cx + 32]) { lampAt(x, iz0 + 17); lampAt(x, iz0 + 42); }
  for (const x of [ix0 + 3, ix1 - 3]) for (const z of [iz0 + 8, iz0 + 20, iz0 + 42]) palm(props, x, z);
}
// the walking street: paving at curb height, benches and planters, and posts at both ends that keep cars out
function walkStreet(sg, mb, props) {
  const c = sg.x0, z0 = blkMinZ(sg.j), z1 = z0 + BLK;
  addCol(c - ROAD / 2 - WALK, z0 + 0.4, c + ROAD / 2 + WALK, z1 - 0.4, 0.5, true);   // no cars, ever
  mb.sidewalk.box(c - ROAD / 2, 0, z0, c + ROAD / 2, 0.12, z1, '#e8cfa8', 4, 'nst');
  for (const z of [z0 + 0.6, z1 - 0.6]) for (let x = c - ROAD / 2 - WALK + 0.5; x <= c + ROAD / 2 + WALK - 0.4; x += 1.5) { props.box(x - 0.13, 0.12, z - 0.13, x + 0.13, 1.1, z + 0.13, '#2e3034'); props.box(x - 0.15, 0.85, z - 0.15, x + 0.15, 0.97, z + 0.15, '#e8c030'); addCol(x - 0.13, z - 0.13, x + 0.13, z + 0.13, 1.1); }
  for (const k of [0.16, 0.34, 0.66, 0.84]) {
    const z = z0 + BLK * k;
    props.box(c - 1.3, 0.12, z - 1.3, c + 1.3, 0.75, z + 1.3, '#c88260'); tree(props, c, z, 2.7, 1.45);
    addCol(c - 1.3, z - 1.3, c + 1.3, z + 1.3, 0.75);
    for (const q of [-1, 1]) props.box(c + q * 2.4 - 0.3, 0.12, z - 1.1, c + q * 2.4 + 0.3, 0.6, z + 1.1, '#a87850');
  }
}
// the river: sandy banks, a wide shallow channel and brush. You can't get in it
function buildRiver(x0, z0, x1, z1, props, scene) {
  const g = new MB(), sand = '#a8946a';
  g.flat(x0, z0, x1, z1, -0.5, sand, 0);
  scene.add(new THREE.Mesh(g.geo(), VC));
  const w = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 24, 46), new THREE.MeshLambertMaterial({ color: 0x4f8fb0 }));
  w.rotation.x = -Math.PI / 2; w.position.set((x0 + x1) / 2 - 12, -0.42, z1 - 36); scene.add(w);
  // a low wall along the streets, then brush and cottonwoods on the bank
  props.box(x0, -0.5, z1 - 0.6, x1, 0.9, z1, '#9a948a'); props.box(x1 - 0.6, -0.5, z0, x1, 0.9, z1, '#9a948a');
  for (let k = 0; k < 90; k++) { const x = rand(x0, x1 - 3), near = Math.random() < 0.5, z = near ? rand(z1 - 11, z1 - 2) : rand(z1 - 70, z1 - 61), q = rand(0.5, 1.4); props.ball(x, -0.3, z, q * 1.2, rand(0.6, 1.5), q * 1.2, pick(['#6f8444', '#82904e', '#5c7838']), 0, 0.3); }
  for (let k = 0; k < 26; k++) { const x = rand(x0, x1 - 6), z = rand(z1 - 78, z1 - 62), h = rand(3, 6); props.post(x, -0.5, z, h, 0.28, 0.16, '#6a563e', 6); props.ball(x, h + 1, z, 2.3, 2.1, 2.3, pick(['#5f8440', '#6c9048', '#547a3a']), 1, 0.25); }
  hills(props, x1, z0 - 20, x0, z0 + 34, 18, true);
  addCol(x0, z0, x1, z1, 0.9);
}
// the freeway along the south edge, up on columns, and its on-ramp (closed for now)
function buildFreeway(F, mb, props, signs) {
  const z0 = WORLDZ + 9, z1 = WORLDZ + 27, y = 5.5, X = WORLDX + 60, rx = roadX(F.ramp);
  mb.concrete.box(-X, y - 1, z0, X, y, z1, '#b0aca4', 6, 'nsb'); mb.asphalt.flat(-X, z0, X, z1, y + 0.01, '#ffffff', 8);
  for (const z of [z0, z1 - 0.4, (z0 + z1) / 2 - 0.2]) { if (z === z0) { props.box(-X, y, z, rx - 5, y + 1, z + 0.4, '#a8a49c'); props.box(rx + 5, y, z, X, y + 1, z + 0.4, '#a8a49c'); } else props.box(-X, y, z, X, y + 1, z + 0.4, '#a8a49c'); }
  for (let x = -X; x < X; x += 18) if (Math.abs(x - rx) > 7) for (const z of [z0 + 3, z1 - 4]) props.box(x, 0, z, x + 1.4, y - 1, z + 1.4, '#9a968e');
  for (let x = -X; x < X; x += 8) for (const z of [z0 + 4.6, z1 - 5]) mb.paint.flat(x, z, x + 3, z + 0.15, y + 0.03, '#d8d8d0');
  for (let k = 0; k < 34; k++) { const e = k % 2, x = rand(-X, X), z = e ? rand(z1 - 7.5, z1 - 2.5) : rand(z0 + 2, z0 + 6.5), c = pick(['#b01818', '#e8e8e8', '#1a1a1e', '#3a5a8a', '#8a8a90', '#c8b080']); props.round(x - 2.1, y + 0.3, z - 0.9, x + 2.1, y + 1, z + 0.9, 0.2, c); props.round(x - 1.1, y + 0.9, z - 0.8, x + 1, y + 1.5, z + 0.8, 0.25, '#1c2a36'); for (const q of [-1.3, 1.3]) props.box(x + q - 0.35, y, z - 0.85, x + q + 0.35, y + 0.6, z + 0.85, '#1a1a1c'); }
  // the ramp climbs from the last road line
  const r0 = WORLDZ - 2, c = new THREE.Color('#5a5b60');
  props.quad([rx - 5, 0.02, r0], [rx - 5, y + 0.02, z0 + 0.5], [rx + 5, y + 0.02, z0 + 0.5], [rx + 5, 0.02, r0], [0, 0.9, -0.4], [0, 0, 1, 1], c);
  for (const q of [-5.3, 5]) for (let k = 0; k < 6; k++) { const a = r0 + (z0 - r0) * k / 6, h = y * (k + 1) / 6; props.box(rx + q, 0, a, rx + q + 0.3, h + 0.9, a + (z0 - r0) / 6, '#a8a49c'); }
  for (let k = 0; k < 8; k++) props.box(rx - 4.8 + k * 1.2, 0.7, r0 - 0.5, rx - 3.6 + k * 1.2, 1.2, r0 - 0.3, k % 2 ? '#e8e8e8' : '#d83a1a');
  for (const q of [-4, 0, 4]) props.box(rx + q - 0.1, 0, r0 - 0.45, rx + q + 0.1, 0.7, r0 - 0.35, '#8a8a8a');
  addCol(rx - 5.3, r0 - 0.6, rx + 5.3, WORLDZ + 2, 0.7);
  const sign = (t, w, h, x, yy, z, bg, fg) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: own(signTex(t, bg, fg)) })); m.position.set(x, yy, z); m.rotation.y = Math.PI; signs.push(m); };
  sign('RAMP CLOSED', 4.4, 1.1, rx, 1.85, r0 - 0.5, '#e87a1a', '#14161c');
  props.box(rx - 7.2, 0, r0 - 0.1, rx - 7, 7.4, r0 + 0.1, '#8a8a8a'); sign(F.name, 6, 1.5, rx - 7.1, 6.6, r0 - 0.15, '#1a6a3a', '#ffffff');
}
// street signs on the lamp posts at every corner: one blade per street, each running along its own street
function buildStreetSigns(props, scene) {
  const names = [...new Set(allSegs().map(q => streetName(q.t, q.i, q.j)))], cv = document.createElement('canvas'), RH = 40;
  cv.width = 512; cv.height = THREE.MathUtils.ceilPowerOfTwo(names.length * RH);
  const g = cv.getContext('2d'), rows = {};
  g.textAlign = 'center'; g.textBaseline = 'middle';
  names.forEach((n, k) => {
    g.fillStyle = '#0e6a3c'; g.fillRect(0, k * RH, 512, RH); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.strokeRect(3, k * RH + 3, 506, RH - 6);
    g.fillStyle = '#ffffff'; let s = 32; g.font = 'bold ' + s + 'px sans-serif'; while (g.measureText(n).width > 490 && s > 14) { s--; g.font = 'bold ' + s + 'px sans-serif'; } g.fillText(n, 256, k * RH + RH / 2 + 2);
    rows[n] = [1 - (k * RH + RH) / cv.height, 1 - k * RH / cv.height];
  });
  const t = own(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const b = new MB(), W = new THREE.Color('#ffffff'), L = 3.6, H = 0.56;
  const blade = (x, z, y, name, alongX) => {
    const [v0, v1] = rows[name], uv = [0, v0, 1, v1], e = 0.03, a = L / 2;
    if (alongX) { b.quad([x - a, y, z + e], [x + a, y, z + e], [x + a, y + H, z + e], [x - a, y + H, z + e], [0, 0, 1], uv, W); b.quad([x + a, y, z - e], [x - a, y, z - e], [x - a, y + H, z - e], [x + a, y + H, z - e], [0, 0, -1], uv, W); }
    else { b.quad([x + e, y, z + a], [x + e, y, z - a], [x + e, y + H, z - a], [x + e, y + H, z + a], [1, 0, 0], uv, W); b.quad([x - e, y, z - a], [x - e, y, z + a], [x - e, y + H, z + a], [x - e, y + H, z - a], [-1, 0, 0], uv, W); }
  };
  for (let i = 0; i <= NBX; i++) for (let j = 0; j <= NBZ; j++) {
    if (!isCorner(i, j)) continue;
    const ew = segKind('h', i, j) ? streetName('h', i, j) : segKind('h', i - 1, j) ? streetName('h', i - 1, j) : null;
    const ns = segKind('v', i, j) ? streetName('v', i, j) : segKind('v', i, j - 1) ? streetName('v', i, j - 1) : null;
    // on two opposite corners, where there's a sidewalk to stand on
    const cx = roadX(i), cz = roadZ(j), o = ROAD / 2 + 1;
    let n = 0;
    for (const [dx, dz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = cx + dx * o, z = cz + dz * o; if (n >= 2 || !blockAt(x, z) || (n === 1 && dx * dz < 0 && blockAt(cx + o, cz + o) && blockAt(cx - o, cz - o))) continue;
      n++; if (ew) blade(x + dx * (L / 2 + 0.1), z, 3.55, ew, true); if (ns) blade(x, z + dz * (L / 2 + 0.1), 4.2, ns, false);   // hung off the side of the post
      if (!CITY.lamps.some(l => Math.abs(l[0] - x) < 0.3 && Math.abs(l[1] - z) < 0.3)) { props.box(x - 0.06, 0.12, z - 0.06, x + 0.06, 4.8, z + 0.06, '#8a8a8a'); addCol(x - 0.1, z - 0.1, x + 0.1, z + 0.1, 4, false, true); }
    }
  }
  scene.add(new THREE.Mesh(b.geo(), new THREE.MeshBasicMaterial({ map: t })));
}
function splitLots(x0, z0, x1, z1, n, keep) {
  const out = [], gap = 1.5, w = (x1 - x0 - gap * (n - 1)) / n, d = (z1 - z0 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push({ x0: x0 + i * (w + gap), z0: z0 + j * (d + gap), x1: x0 + i * (w + gap) + w, z1: z0 + j * (d + gap) + d });
  // sometimes merge two lots into one bigger building
  if (!keep && n === 2 && Math.random() < 0.35) { return [{ x0, z0, x1, z1 }]; }
  return out;
}
function building(wall, roof, L, h, tint, tile, edge, even) {
  walls(wall, L, h, tint, even); const { x0, z0, x1, z1 } = L, o = 0.16, t = 0.42, lip = new THREE.Color(tint).multiplyScalar(1.6);
  roof.box(x0, h, z0, x1, h + 0.01, z1, '#c8c2b6', 4, 't');
  // a ledge around the roof, standing out a little
  for (const q of [[x0 - o, z0 - o, x1 + o, z0 + t], [x0 - o, z1 - t, x1 + o, z1 + o], [x0 - o, z0 + t, x0 + t, z1 - t], [x1 - t, z0 + t, x1 + o, z1 - t]]) roof.box(q[0], h - 0.3, q[1], q[2], h + 0.55, q[3], lip, 4);
  // what's up there: air conditioners, a stair hut on the big ones
  const w = x1 - x0, d = z1 - z0; if (w > 7 && d > 7) for (let k = 0; k < (w * d > 260 ? 3 : 1); k++) { const x = rand(x0 + 1.6, x1 - 3.4), z = rand(z0 + 1.6, z1 - 3); roof.box(x, h, z, x + 1.8, h + 1.1, z + 1.4, '#d8dad8', 0, 'nsewt'); roof.box(x + 0.3, h + 1.1, z + 0.2, x + 1.5, h + 1.2, z + 1.2, '#5a5e62', 0, 'nsewt'); }
  if (h > 14 && w > 10 && d > 10) roof.box(x0 + w * 0.3, h, z0 + d * 0.3, x0 + w * 0.3 + 4, h + 2.6, z0 + d * 0.3 + 3.4, lip, 4, 'nsewt');
  addCol(x0, z0, x1, z1, h);
}
function buildPark(x0, z0, x1, z1, props) {
  for (let i = 0; i < 14; i++) {
    const x = rand(x0 + 3, x1 - 3), z = rand(z0 + 3, z1 - 3);
    tree(props, x, z, rand(2.2, 2.9), rand(1.4, 2.1));
    addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4);
  }
  // fountain in the middle
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  turned(props, cx, cz, [[3, 0.12], [3, 0.72], [2.6, 0.72], [2.6, 0.5]], '#c8c0b0', 16); turned(props, cx, cz, [[2.6, 0.6], [0.02, 0.62]], '#5aa4c8', 16); turned(props, cx, cz, [[0.35, 0.5], [0.28, 1.7], [1.3, 2], [1.2, 2.1], [0.02, 2.1]], '#c8c0b0', 12);
  addCol(cx - 3, cz - 3, cx + 3, cz + 3, 0.7);
}

// HUNTER PARK: warehouses and container stacks
function dockLot(L, mb, props, filler, yard0) {
  if (filler && yard0) {
    // a container yard: stacks of shipping containers in rows (the Container Heist needs at least one)
    const cols = ['#b83a2a', '#2a6ab8', '#3a8a3a', '#d8a030', '#7a7a80', '#8a3a7a'], yard = { L, stacks: [] };
    for (let x = L.x0 + 1; x + 2.5 < L.x1; x += 3.4) for (let z = L.z0 + 1; z + 6.2 < L.z1; z += 7.4) {
      const n = irand(1, 3), col = pick(cols);
      for (let k = 0; k < n; k++) { const c = k ? pick(cols) : col, d = new THREE.Color(c).multiplyScalar(0.8), y = k * 2.6; props.box(x + 0.04, y, z + 0.04, x + 2.46, y + 2.5, z + 6.06, c); for (let q = z + 0.5; q < z + 5.9; q += 0.62) props.box(x, y + 0.15, q, x + 2.5, y + 2.35, q + 0.3, d, 0, 'nsew'); for (const e of [z, z + 5.98]) { props.box(x, y, e, x + 2.5, y + 0.16, e + 0.12, d); props.box(x, y + 2.36, e, x + 2.5, y + 2.52, e + 0.12, d); props.box(x + 1.2, y + 0.1, e, x + 1.3, y + 2.4, e + 0.12, d); } }
      addCol(x, z, x + 2.5, z + 6.1, n * 2.6);
      yard.stacks.push({ x: x + 1.25, z0: z, z1: z + 6.1, col });
    }
    CITY.yards.push(yard);
    return;
  }
  const h = rand(7, 13), tint = pick(['#b8b8b0', '#a8a49a', '#c0b8a8', '#9aa0a8']);
  building(mb.concrete, mb.roof, L, h, tint, 4);   // plain concrete walls with a painted stripe
  { const c = pick(['#b8482e', '#2e6a9a', '#3a7a4a', '#c89a30', '#5a6068']); for (const [z, e] of [[L.z0 - 0.04, 0.04], [L.z1, 0.04]]) props.box(L.x0, 4, z, L.x1, 4.7, z + e, c); for (const [x, e] of [[L.x0 - 0.04, 0.04], [L.x1, 0.04]]) props.box(x, 4, L.z0, x + e, 4.7, L.z1, c); }
  // roll-up doors on the long sides
  for (let x = L.x0 + 2; x + 3 < L.x1; x += 6) { rollup(props, face(x + 1.5, L.z0, [0, -1]), 1.5, 3.2); rollup(props, face(x + 1.5, L.z1, [0, 1]), 1.5, 3.2); }
}
// CANYON CREST: a mansion on a lawn, hedges and trees
function hillsLot(L, mb, props, filler, B) {
  const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
  const w = (L.x1 - L.x0) * 0.62, d = (L.z1 - L.z0) * 0.55;
  if (filler) {
    const H = { x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2 };
    const brick = Math.random() < 0.4;
    building(mb[brick ? 'brick' : 'stucco'], mb.roof, H, rand(6, 9), brick ? pick(['#f0e0d0', '#e0c8b8']) : pick(['#ffffff', '#f4ecd8', '#e8eef4']), 4, false, !!B);
    // the front door faces the closest side street
    if (B) { const e = cx > (B.x0 + B.x1) / 2, hx = e ? H.x1 : H.x0, q = e ? 1 : -1; frontDoor(props, face(hx, cz, [q, 0]), 0.6, 2.4, '#7a4426'); CITY.porches.push({ x: hx + q * 1.1, z: cz, sx: e ? B.x1 + 2.6 : B.x0 - 2.6, sz: cz, block: B.x0 + ',' + B.z0 }); }
    // a pool or a fountain out front
    if (Math.random() < 0.5) props.box(L.x0 + 1.5, 0.13, L.z0 + 1.5, L.x0 + 6.5, 0.16, L.z0 + 4.5, '#4ab8e8');
  }
  // hedge border and a few trees
  for (let x = L.x0; x < L.x1; x += 1.5) props.round(x, 0.12, L.z0, Math.min(L.x1, x + 1.5), 0.9 + rand(-0.05, 0.05), L.z0 + 0.6, 0.14, pick(['#4a7a34', '#437030', '#52823a'])); addCol(L.x0, L.z0, L.x1, L.z0 + 0.6, 0.9);
  for (let i = 0; i < 2; i++) {
    const x = rand(L.x0 + 1, L.x1 - 1), z = rand(L.z1 - 3, L.z1 - 1);
    tree(props, x, z, 2.2, rand(1.2, 1.7));
    addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4);
  }
}
// the gas station's front yard: a driveway across the sidewalk, two pumps on an island, a canopy over them and a price sign.
// (u, v) = along the front, out from the store's front wall
function buildPumps(door, dx, dz, cfg, signs) {
  const b = new MB(), D = cfg.back + cfg.trim, box = (u0, y0, v0, u1, y1, v1, c) => { const p = [door.x + dz * u0 + dx * v0, door.z - dx * u0 + dz * v0], q = [door.x + dz * u1 + dx * v1, door.z - dx * u1 + dz * v1]; const r = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; if (c) b.box(r[0], y0, r[1], r[2], y1, r[3], c); return r; };
  box(-8.4, 0.12, 0, 8.4, 0.14, D, '#4a4a4e'); box(-7.6, 0.12, D, 7.6, 0.14, D + WALK, '#8a8a88');   // the yard, and the driveway over the sidewalk
  for (const u of [-5.4, 5.4]) box(u - 0.06, 0.14, 0.5, u + 0.06, 0.15, D - 0.3, '#e8c030');
  const v = D - 1.4;   // the pump island: a car fits on both sides of it
  box(-4.6, 0.12, v - 0.5, 4.6, 0.3, v + 0.5, '#c8c4b8');
  for (const u of [-2.7, 2.7]) {
    box(u - 0.45, 0.3, v - 0.3, u + 0.45, 1.85, v + 0.3, '#f0f0ec'); box(u - 0.47, 1.45, v - 0.32, u + 0.47, 1.85, v + 0.32, '#e81e1e');
    for (const s of [-1, 1]) { box(u - 0.28, 1.0, v + s * 0.3, u + 0.28, 1.35, v + s * 0.33, '#1a2a2e'); box(u - 0.2, 0.55, v + s * 0.3, u + 0.2, 0.85, v + s * 0.33, '#3a3a40'); }
    box(u + 0.45, 0.8, v - 0.08, u + 0.55, 1.3, v + 0.08, '#1a1a1e'); box(u + 0.5, 0.45, v - 0.03, u + 0.56, 0.85, v + 0.03, '#1a1a1e');
    addCol(...box(u - 0.5, 0, v - 0.35, u + 0.5, 0, v + 0.35), 1.85);
  }
  for (const u of [-4.2, 4.2]) { box(u - 0.16, 0.3, v - 0.16, u + 0.16, 4.5, v + 0.16, '#d8d8d4'); addCol(...box(u - 0.2, 0, v - 0.2, u + 0.2, 0, v + 0.2), 5, false, true); }
  box(-6.4, 4.5, v - 2.5, 6.4, 5.2, v + 2.5, '#f4f4f0'); for (const s of [-1, 1]) box(-6.42, 4.62, v + s * 2.5, 6.42, 4.8, v + s * 2.53, '#e81e1e');
  for (const u of [-3.2, 3.2]) box(u - 0.9, 4.46, v - 0.5, u + 0.9, 4.5, v + 0.5, '#fffbe0');
  // the price sign on its pole, by the sidewalk
  box(-7.9, 0.12, D - 0.6, -7.7, 7.9, D - 0.4, '#8a8e96'); box(-8.3, 6, D - 0.62, -5.7, 7.9, D - 0.38, '#f4f4f0'); addCol(...box(-7.95, 0, D - 0.65, -7.65, 0, D - 0.35), 5, false, true);
  signs.push(new THREE.Mesh(b.geo(), VC));
  const at = (u, y, v, t, w, h, bg, fg) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: own(signTex(t, bg, fg, w / h)) })); m.position.set(door.x + dz * u + dx * v, y, door.z - dx * u + dz * v); m.rotation.y = Math.atan2(dx, dz); signs.push(m); };
  at(0, 4.98, v + 2.56, 'PASS THE GAS', 4.4, 0.95, '#e81e1e', '#ffffff'); at(-7, 7.4, D - 0.36, 'PASS THE GAS', 2.4, 0.8, '#e81e1e', '#ffffff'); at(-7, 6.5, D - 0.36, 'REGULAR 5.49', 2.4, 0.8, '#1a1a1e', '#ffd23a');
  at(0, 3.3, 0.06, 'SNACKS · ICE · LOTTO', 4.6, 0.6, '#1a3a6a', '#ffffff');
}
// the golf club's lots are fairways: grass, a flag, sand traps
function buildGolf(lots, props) {
  for (const L of lots) {
    props.box(L.x0, 0.13, L.z0, L.x1, 0.15, L.z1, '#6ab04a');
    const x = rand(L.x0 + 4, L.x1 - 4), z = rand(L.z0 + 4, L.z1 - 4);
    props.box(x - 0.05, 0.15, z - 0.05, x + 0.05, 3, z + 0.05, '#e8e8e8'); props.box(x + 0.05, 2.3, z - 0.02, x + 1.1, 2.9, z + 0.02, '#e81e1e');
    props.box(L.x0 + 2, 0.15, L.z1 - 5, L.x0 + 7, 0.17, L.z1 - 2, '#e8d8a0');
  }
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
    pizza: { w: 12, d: 10, h: 7, mat: 'brick', tint: '#e0c8b0', sign: ["CHECKER'S\nPIZZA", '#c81e1e', '#ffe080'] },
    diner: { w: 16, d: 10, h: 6, mat: 'stucco', tint: '#e8e0d0', sign: ["ROSE'S CAFE", '#1a8a9a', '#ffffff'] },
    taco: { w: 12, d: 10, h: 6, mat: 'stucco', tint: '#f0d890', sign: ['TACOS', '#2a8a3a', '#ffe040'] },
    hospital: { w: 30, d: 18, h: 16, mat: 'tower', tint: '#f0f0f4', sign: ['HOSPITAL', '#ffffff', '#d81e1e'] },
    loft: { w: 16, d: 12, h: 12, mat: 'brick', tint: '#b89888', sign: null },
    autobody: { w: 22, d: 14, h: 8, mat: 'stucco', tint: '#c0c0b8', sign: ['HUNTER PARK AUTO BODY', '#2a2a30', '#ff8a1a'] },
    depot: { w: 30, d: 20, h: 10, mat: 'stucco', tint: '#9aa0a8', sign: ['ARMORED TRANSPORT', '#1a3a2a', '#e8c030'] },
    pawn: { w: 14, d: 10, h: 7, mat: 'brick', tint: '#d8c0a0', sign: ['PAWN', '#1a1a1a', '#e8c030'] },
    nightclub: { w: 26, d: 16, h: 12, mat: 'glass', tint: '#3a2a4a', sign: ['NIGHTCLUB', '#0a0a14', '#ff3ad8'] },
    bank: { w: 28, d: 18, h: 14, mat: 'stucco', tint: '#f4f0e4', sign: ['FIRST BANK OF ' + NAMES.city, '#1a2a4a', '#e8c030'] },
    mansion: { w: 26, d: 18, h: 11, mat: 'stucco', tint: '#fff8ec', sign: null },
    golf: { w: 22, d: 14, h: 8, mat: 'brick', tint: '#f0e8d8', sign: ['SNOOTY CANYON\nGOLF CLUB', '#1a4a2a', '#ffffff'] },
    jewelry: { w: 16, d: 10, h: 8, mat: 'glass', tint: '#f4f4f8', sign: ['JEWELRY', '#0a0a14', '#e8c030'] },
    estate: { w: 26, d: 18, h: 10, mat: 'stucco', tint: '#f8f0e0', sign: null },
    // rob-only businesses
    barber: { w: 12, d: 10, h: 6, mat: 'brick', tint: '#e0c8c0', sign: ['CUT ME\nBARBER SHOP', '#f4f4f4', '#c81e1e'] },
    nails: { w: 12, d: 10, h: 7, mat: 'glass', tint: '#fff0f8', sign: ["KAYLA'S\nHAIR & NAILS", '#ff6ab8', '#ffffff'] },
    phones: { w: 12, d: 10, h: 8, mat: 'tower', tint: '#e0e4ec', sign: ['CRACK HOUSE', '#1a2a4a', '#3ad8ff'], glass: 'PHONE REPAIR' },
    liquor: { w: 12, d: 10, h: 6, mat: 'stucco', tint: '#b8b0a0', sign: ['LIQUOR', '#1a1a1a', '#ffd23a'] },
    tattoo: { w: 12, d: 10, h: 6, mat: 'brick', tint: '#a89890', sign: ['TATTOO', '#0a0a0a', '#ff3a3a'] },
    gas: { w: 14, d: 10, h: 5, mat: 'stucco', tint: '#e8e8e0', sign: null, back: 4, trim: 2 },   // set back from the street, with pumps out front (buildPumps)
    motel: { w: 22, d: 10, h: 7, mat: 'stucco', tint: '#d8c8a0', sign: ['KNOCKERS\nMOTEL', '#1a3a5a', '#ff8a3a'], glass: 'VACANCY' },
    speedwash: { w: 18, d: 12, h: 6, mat: 'stucco', tint: '#f0e8a0', sign: ['SPEED WASH', '#e8c030', '#1a1a1a'] },
    checks: { w: 12, d: 10, h: 7, mat: 'stucco', tint: '#e8e8d8', sign: ['CASH ME\nOUTSIDE', '#1a6a2a', '#ffffff'], glass: 'CHECKS CASHED' },
    sneakers: { w: 16, d: 12, h: 9, mat: 'glass', tint: '#f4f4f4', sign: ['KICK IT', '#0a0a0a', '#ffffff'], glass: 'SNEAKERS' },
    sportsbar: { w: 18, d: 14, h: 7, mat: 'brick', tint: '#b89888', sign: ['SPORTS BAR', '#0a2a5a', '#ffd23a'] },
    dispensary: { w: 16, d: 12, h: 7, mat: 'stucco', tint: '#f4f8f0', sign: ['JUANA SMOKE', '#1a5a2a', '#c8ff8a'], glass: 'DISPENSARY' },
    gold: { w: 12, d: 10, h: 8, mat: 'tower', tint: '#e8e0c8', sign: ['WE BUY GOLD', '#1a1a1a', '#e8c030'] },
  }[name] || { w: 12, d: 10, h: 6, mat: hoodOf(bx, bz) === 'flats' ? 'brick' : 'stucco', tint: '#e0d8d0', sign: ['DAY n NITE', '#c81e1e', '#ffffff'] };
  const cxm = (ix0 + ix1) / 2, czm = (iz0 + iz1) / 2;
  let L, door, out, a;
  // front face flush with the inner edge of the sidewalk
  if (side === 'n') { L = { x0: cxm - cfg.w / 2, z0: iz0, x1: cxm + cfg.w / 2, z1: iz0 + cfg.d }; door = { x: cxm, z: iz0 }; out = { x: cxm, z: iz0 - 2.2 }; a = Math.PI; }
  if (side === 's') { L = { x0: cxm - cfg.w / 2, z0: iz1 - cfg.d, x1: cxm + cfg.w / 2, z1: iz1 }; door = { x: cxm, z: iz1 }; out = { x: cxm, z: iz1 + 2.2 }; a = 0; }
  if (side === 'w') { L = { x0: ix0, z0: czm - cfg.w / 2, x1: ix0 + cfg.d, z1: czm + cfg.w / 2 }; door = { x: ix0, z: czm }; out = { x: ix0 - 2.2, z: czm }; a = -Math.PI / 2; }
  if (side === 'e') { L = { x0: ix1 - cfg.d, z0: czm - cfg.w / 2, x1: ix1, z1: czm + cfg.w / 2 }; door = { x: ix1, z: czm }; out = { x: ix1 + 2.2, z: czm }; a = Math.PI / 2; }
  const dx = Math.sin(a), dz = Math.cos(a), px = -dz, pz = dx;   // outward normal and along-face direction
  const L0 = Object.assign({}, L);   // where it would stand on the sidewalk: the neighbors line up with this
  if (cfg.back) {   // moved back into the alley (and a little shallower), leaving room out front
    const f = cfg.back + cfg.trim, mv = (k, n, q) => { L[k] -= n * q; };
    if (dz > 0.5) { mv('z0', 1, cfg.back); mv('z1', 1, f); } else if (dz < -0.5) { mv('z1', -1, cfg.back); mv('z0', -1, f); } else if (dx > 0.5) { mv('x0', 1, cfg.back); mv('x1', 1, f); } else { mv('x1', -1, cfg.back); mv('x0', -1, f); }
    door = { x: door.x - dx * f, z: door.z - dz * f }; out = { x: out.x - dx * f, z: out.z - dz * f };
  }
  building(mb[cfg.mat], mb.roof, L, cfg.h, cfg.tint, 4, false, true);
  // door (or a whole shop front) + sign on the front face
  const shop = !!cfg.sign || name === 'gas', roll = name === 'warehouse' || name === 'chop', dw = roll ? 3 : 0.8, dh = roll ? 4 : 2.3, big = cfg.w > 18;
  const door3 = new MB(), F = face(door.x, door.z, [Math.round(dx), Math.round(dz)]), base = { brick: '#b89880', stucco: '#e2d0b0', tower: '#b9b6ae', glass: '#8a98a4' }[cfg.mat], wallC = new THREE.Color(base).multiply(new THREE.Color(cfg.tint));
  if (roll) rollup(door3, F, dw, dh);
  else if (shop) storefront(door3, F, Math.min(cfg.w / 2 - 0.5, 7), wallC, cfg.mat === 'glass' || cfg.mat === 'tower' ? '#30343a' : '#efe9dc', big || !cfg.sign ? null : ({ '#ffffff': cfg.sign[2], '#f4f4f4': cfg.sign[2], '#e8e8e8': cfg.sign[2] }[cfg.sign[1]] || cfg.sign[1]));
  else { frontDoor(door3, F, dw, dh, name === 'safehouse' ? '#7a4a24' : '#3a3e46'); for (const u of [-1.35, 1.35]) { F.box(door3, u - 0.09, 1.9, u + 0.09, 2.2, 0, 0.18, '#2a2a2e'); F.box(door3, u - 0.06, 1.94, u + 0.06, 2.14, 0.1, 0.2, '#ffe8b0'); } }
  if (name === 'safehouse') door3.ball(door.x + dx * 0.2, dh + 0.55, door.z + dz * 0.2, 0.17, 0.17, 0.17, '#ffd23a', 1);
  signs.push(new THREE.Mesh(door3.geo(), VC));
  if (cfg.sign) {
    const sw = Math.min(cfg.w * 0.55, 9), sh = sw / 4, sy = Math.min(cfg.h - 0.5 - sh / 2, Math.max(dh + 1.6, 3.25 + sh / 2)), sm = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: signTex(...cfg.sign) }));
    MAT.signs = MAT.signs || []; MAT.signs.push(sm.material); own(sm.material.map);
    sm.position.set(door.x + dx * 0.2, sy, door.z + dz * 0.2); sm.rotation.y = a; signs.push(sm);
    const fb = new MB(); F.box(fb, -sw / 2 - 0.08, sy - sh / 2 - 0.08, sw / 2 + 0.08, sy + sh / 2 + 0.08, 0, 0.19, cfg.sign[1]); signs.push(new THREE.Mesh(fb.geo(), VC));
  }
  // lettering on the glass, one on each side of the door
  if (cfg.glass) {
    const w1 = Math.min(cfg.w / 2 - 0.5, 7) - 0.35, w = Math.min(3.5, w1 - 1.5), map = own(tex(512, 128, (g, tw, th) => { let q = 92; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; do { q -= 2; g.font = '900 ' + q + 'px Arial, sans-serif'; } while (g.measureText(cfg.glass).width > tw - 20); g.fillText(cfg.glass, tw / 2, th / 2); }, false));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })), u = s * (1.3 + w1) / 2; m.position.set(door.x + dz * u + dx * 0.15, 1.45, door.z - dx * u + dz * 0.15); m.rotation.y = a; signs.push(m); }
  }
  const place = { x: out.x, z: out.z, a, door, name, b: [bx, bz], hood: hoodOf(bx, bz) };
  if (name.startsWith('store')) { place.store = true; CITY.stores.push(place); }
  CITY.places[name] = place;
  // the gun fence works the back alley behind the bar
  if (name === 'bar' && side === 's') CITY.places.fence = { x: ix1 - 2.6, z: L.z0 - 2.75, a: Math.PI / 2, name: 'fence', alley: true };
  if (name === 'gas') buildPumps(door, dx, dz, cfg, signs);
  // filler buildings on the far half of the block
  const lots = [];
  const f = 1.5;
  if (side === 'n') lots.push({ x0: ix0, z0: L0.z1 + f + 4, x1: ix1, z1: iz1 });
  if (side === 's') lots.push({ x0: ix0, z0: iz0, x1: ix1, z1: L0.z0 - f - 4 });
  if (side === 'w') lots.push({ x0: L0.x1 + f + 4, z0: iz0, x1: ix1, z1: iz1 });
  if (side === 'e') lots.push({ x0: ix0, z0: iz0, x1: L0.x0 - f - 4, z1: iz1 });
  // side lots beside the special building
  if (side === 'n' || side === 's') { if (L0.x0 - ix0 > 8) lots.push({ x0: ix0, z0: L0.z0, x1: L0.x0 - f, z1: L0.z1 }); if (ix1 - L0.x1 > 8) lots.push({ x0: L0.x1 + f, z0: L0.z0, x1: ix1, z1: L0.z1 }); }
  else { if (L0.z0 - iz0 > 8) lots.push({ x0: L0.x0, z0: iz0, x1: L0.x1, z1: L0.z0 - f }); if (iz1 - L0.z1 > 8) lots.push({ x0: L0.x0, z0: L0.z1 + f, x1: L0.x1, z1: iz1 }); }
  return lots.filter(l => l.x1 - l.x0 > 6 && l.z1 - l.z0 > 6);
}
// ATMs: outside every Day n Nite, the bank, the gas station and the mall, against the front wall, to one side of the door
function buildAtms(scene) {
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  const add = (P, u) => {
    const dx = Math.round(Math.sin(P.a)), dz = Math.round(Math.cos(P.a)), x = P.door.x + dz * u, z = P.door.z - dx * u, w = 0.45, d = 0.64;
    const x0 = dx ? Math.min(x, x + dx * d) : x - w, x1 = dx ? Math.max(x, x + dx * d) : x + w, z0 = dz ? Math.min(z, z + dz * d) : z - w, z1 = dz ? Math.max(z, z + dz * d) : z + w, f = dx > 0 ? 'e' : dx < 0 ? 'w' : dz > 0 ? 's' : 'n';
    const mk = broken => { const b = new MB(), l = new MB(), g = new THREE.Group(); PIECES.atm(frame(b, x0, z0, x1, z1, f), { L: frame(l, x0, z0, x1, z1, f), broken }); g.add(casts(new THREE.Mesh(b.geo(), VS))); if (!l.empty) g.add(new THREE.Mesh(l.geo(), lit)); g.position.y = P.name === 'mall' ? 0.02 : 0.12; scene.add(g); return g; };
    const ok = mk(false), bad = mk(true); bad.visible = false; addCol(x0, z0, x1, z1, 1.9);
    CITY.atms.push({ kind: 'atm', P, x0, z0, x1, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, y0: 0.1, y1: 2, a: P.a, x: x + dx * (d + 0.75), z: z + dz * (d + 0.75), u, ok, bad, hp: 300, hpMax: 300, dead: false, until: 0 });
  };
  for (const P of CITY.stores) add(P, 5.2);
  for (const [k, u] of [['bank', 8.8], ['gas', 5.6], ['mall', 5.4]]) if (CITY.places[k]) add(CITY.places[k], u);
}
// parking: along the curb, mid-block, both sides of every road
function buildParking() {
  // parked facing the way traffic drives on that side (right-hand traffic: right of heading a is (-cos a, sin a))
  for (const q of allSegs()) {
    if (q.kind !== 'road') continue;
    for (const s of [-1, 1]) for (const o of [-12, 12]) {
      if (Math.random() >= 0.5) continue;
      const P = q.t === 'v' ? { x: q.x0 + s * 5.85, z: blkCenterZ(q.j) + o, a: s > 0 ? Math.PI : 0 } : { x: blkCenterX(q.i) + o, z: q.z0 + s * 5.85, a: s > 0 ? Math.PI / 2 : -Math.PI / 2 };
      // not across the mall's driveways
      const M = CITY.places.mall; if (M && q.t === 'h' && s > 0 && Math.abs(q.z0 - (M.z - 65)) < 12 && Math.abs(Math.abs(P.x - M.x) - 30) < 8) continue;
      CITY.parking.push(P);
    }
  }
}
