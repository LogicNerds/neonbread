// The city: a 10x6 grid of blocks (Docks | Downtown/Flats | Hills). Builds the meshes (merged by material), the colliders,
// the road graph for traffic, sidewalk loops for pedestrians, parking spots and the named places.
import { THREE, R, MB, TEX, MAT, VC, signTex } from './gfx.js';
import { NBX, NBZ, BLK, ROAD, PITCH, HALFX, HALFZ, WALK, roadX, roadZ, blkMinX, blkMinZ, blkCenterX, blkCenterZ, WORLDX, WORLDZ, SPOTS, NAMES, hoodOf, hoodAt, HOOD_NAME, ROB_BIZ } from './config.js';
import { G, rand, irand, pick } from './state.js';

export const CITY = {
  cols: [],            // building colliders {x0,z0,x1,z1,h}
  hash: new Map(),     // cell -> collider indices
  loops: [],           // sidewalk loops: [[x,z] x4]
  parking: [],         // {x,z,a}
  places: {},          // name -> {x,z,a, door:{x,z}}
  stores: [],
  buyers: [],          // corners where buyers hang out
  debtors: [],
  blockKind: [],       // [bx][bz] -> 'down' | 'flats' | 'docks' | 'hills' | 'park' | <special>
  lamps: [],
  yards: [],           // Docks container yards: { L, stacks: [{ x, z0, z1, col }] }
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
  const fx = (x + HALFX - ROAD / 2) / PITCH, fz = (z + HALFZ - ROAD / 2) / PITCH;
  const bx = Math.floor(fx), bz = Math.floor(fz);
  if (bx < 0 || bz < 0 || bx >= NBX || bz >= NBZ) return null;
  if ((fx - bx) * PITCH > BLK || (fz - bz) * PITCH > BLK) return null;  // on a road
  return [bx, bz];
}
export const groundY = (x, z) => blockAt(x, z) ? 0.12 : 0;
export const areaName = (x, z) => ({ down: NAMES.downtown, flats: NAMES.flats, docks: NAMES.docks, hills: NAMES.hills })[hoodAt(x, z)] || HOOD_NAME[hoodAt(x, z)];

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
  const EX = WORLDX + 60, EZ = WORLDZ + 60;
  mb.asphalt.flat(-WORLDX - 4, -EZ, EX, EZ, 0, '#ffffff', 8);
  // dashed centre lines + crosswalks
  for (let i = 0; i <= NBX; i++) for (let j = 0; j < NBZ; j++) {   // N-S roads
    const c = roadX(i), a = blkMinZ(j) + 3, b = a + BLK - 6;
    for (let s = a; s < b; s += 4) mb.paint.flat(c - 0.08, s, c + 0.08, s + 2, 0.02, '#c8b030');
  }
  for (let j = 0; j <= NBZ; j++) for (let i = 0; i < NBX; i++) {   // E-W roads
    const c = roadZ(j), a = blkMinX(i) + 3, b = a + BLK - 6;
    for (let s = a; s < b; s += 4) mb.paint.flat(s, c - 0.08, s + 2, c + 0.08, 0.02, '#c8b030');
  }
  for (let i = 0; i <= NBX; i++) {
    for (let j = 0; j <= NBZ; j++) {
      const cx = roadX(i), cz = roadZ(j);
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
  for (const k of ['studio', 'rowhouse', 'penthouse', 'laundromat', 'carwash', 'pizza', 'diner', 'taco', 'hospital', 'loft', 'autobody', 'depot', 'pawn', 'nightclub', 'bank', 'mansion', 'golf', 'jewelry', 'estate'].concat(Object.keys(ROB_BIZ))) tag(SPOTS[k].b, k);

  for (let bx = 0; bx < NBX; bx++) {
    CITY.blockKind[bx] = [];
    for (let bz = 0; bz < NBZ; bz++) {
      const x0 = blkMinX(bx), z0 = blkMinZ(bz), x1 = x0 + BLK, z1 = z0 + BLK;
      const hood = hoodOf(bx, bz), down = hood === 'down';
      const sp = special[bx + ',' + bz];
      CITY.blockKind[bx][bz] = sp || hood;
      // sidewalk slab (raised) + inner ground
      mb.sidewalk.box(x0, 0, z0, x1, 0.12, z1, '#ffffff', 4, 'nsewt');
      const ix0 = x0 + WALK, iz0 = z0 + WALK, ix1 = x1 - WALK, iz1 = z1 - WALK;
      if (sp === 'park' || hood === 'hills') mb.grass.flat(ix0, iz0, ix1, iz1, 0.125, hood === 'hills' ? '#c8e0b0' : '#ffffff', 6);
      else if (down) mb.concrete.flat(ix0, iz0, ix1, iz1, 0.125, '#d0d0cc', 6);
      else if (hood === 'docks') mb.concrete.flat(ix0, iz0, ix1, iz1, 0.125, '#a8a8a0', 6);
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
      else lots = down || hood === 'docks' || hood === 'hills' ? splitLots(ix0, iz0, ix1, iz1, 2) : splitLots(ix0, iz0, ix1, iz1, 3);
      if (sp === 'golf') { buildGolf(lots, props); continue; }
      for (const L of lots) {
        if (hood === 'docks') { dockLot(L, mb, props, !sp); continue; }
        if (hood === 'hills') { hillsLot(L, mb, props, !sp); continue; }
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
  // the city keeps going past the ring road (fog hides the end): more city north and south,
  // the bay to the west of the Docks, green hills east of the Hills
  for (let s = -WORLDX - 10; s < WORLDX + 40; s += 24) for (const side of [-1, 1]) {
    const h = hoodAt(s + 11, 0);
    const z0 = side < 0 ? -WORLDZ - 26 : WORLDZ + 2, z1 = side < 0 ? -WORLDZ - 2 : WORLDZ + 26;
    if (h === 'hills') { props.box(s, 0, z0, s + 22, rand(3, 9), z1, '#4a6a3a'); continue; }
    if (h === 'docks') { building(mb.stucco, mb.roof, { x0: s, z0, x1: s + 22, z1 }, rand(7, 13), '#a8a8a0', 4, true); continue; }
    building(Math.random() < 0.5 ? mb.tower : mb.brick, mb.roof, { x0: s, z0, x1: s + 22, z1 }, rand(10, 40), '#c8c8c8', 4, true);
  }
  for (let s = -WORLDZ - 40; s < WORLDZ + 40; s += 24) props.box(WORLDX + 2, 0, s, WORLDX + 40, rand(4, 14), s + 24, '#4a6a3a');   // the hills
  // the bay: water past the west ring road, with a seawall and bollards
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 2 * WORLDZ + 400), new THREE.MeshLambertMaterial({ color: 0x1e3a5a }));
  water.rotation.x = -Math.PI / 2; water.position.set(-WORLDX - 4 - 200, -0.6, 0); R.scene.add(water);
  props.box(-WORLDX - 4, -0.6, -WORLDZ - 60, -WORLDX - 2.5, 0.5, WORLDZ + 60, '#7a7a74');
  for (let z = -WORLDZ; z < WORLDZ; z += 10) props.box(-WORLDX - 3.5, 0.5, z, -WORLDX - 3, 1.1, z + 0.5, '#3a3a3e');
  // lamp heads (glow at night)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x8a8a80 }); MAT.lamps.push(lampMat);
  const lb = new MB();
  for (const [lx, lz] of CITY.lamps) lb.box(lx - 0.25, 5.1, lz - 0.25, lx + 0.25, 5.35, lz + 0.25, '#ffffff');
  R.scene.add(new THREE.Mesh(lb.geo(), lampMat));
  // pools of light under the street lamps (night only)
  const pc = document.createElement('canvas'); pc.width = pc.height = 64; const pg = pc.getContext('2d');
  const rg = pg.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,230,160,.55)'); rg.addColorStop(1, 'rgba(255,230,160,0)'); pg.fillStyle = rg; pg.fillRect(0, 0, 64, 64);
  const poolGeo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
  CITY.lamps.forEach(([lx, lz], i) => { const r = 7, y = 0.16; pos.push(lx - r, y, lz - r, lx + r, y, lz - r, lx + r, y, lz + r, lx - r, y, lz + r); uv.push(0, 0, 1, 0, 1, 1, 0, 1); const b = i * 4; idx.push(b, b + 2, b + 1, b, b + 3, b + 2); });
  poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); poolGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); poolGeo.setIndex(idx);
  const pools = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pools.visible = !!G.night; MAT.pools.push(pools); R.scene.add(pools);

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

// THE DOCKS: warehouses and container stacks
function dockLot(L, mb, props, filler) {
  const w = L.x1 - L.x0, d = L.z1 - L.z0;
  if (filler && (Math.random() < 0.4 || !CITY.yards.length)) {
    // a container yard: stacks of shipping containers in rows (the first Docks filler lot is always one: the Container Heist needs it)
    const cols = ['#b83a2a', '#2a6ab8', '#3a8a3a', '#d8a030', '#7a7a80', '#8a3a7a'], yard = { L, stacks: [] };
    for (let x = L.x0 + 1; x + 2.5 < L.x1; x += 3.4) for (let z = L.z0 + 1; z + 6.2 < L.z1; z += 7.4) {
      const n = irand(1, 3), col = pick(cols);
      for (let k = 0; k < n; k++) props.box(x, k * 2.6, z, x + 2.5, k * 2.6 + 2.5, z + 6.1, k ? pick(cols) : col);
      addCol(x, z, x + 2.5, z + 6.1, n * 2.6);
      yard.stacks.push({ x: x + 1.25, z0: z, z1: z + 6.1, col });
    }
    CITY.yards.push(yard);
    return;
  }
  const h = rand(7, 13), tint = pick(['#b8b8b0', '#a8a49a', '#c0b8a8', '#9aa0a8']);
  building(mb.stucco, mb.roof, L, h, tint, 4);
  // roll-up doors on the long sides
  for (let x = L.x0 + 2; x + 3 < L.x1; x += 6) { props.box(x, 0.12, L.z0 - 0.04, x + 3, 3.4, L.z0, '#5a5e62'); props.box(x, 0.12, L.z1, x + 3, 3.4, L.z1 + 0.04, '#5a5e62'); }
  void w; void d;
}
// THE HILLS: a mansion on a lawn, hedges and trees
function hillsLot(L, mb, props, filler) {
  const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
  const w = (L.x1 - L.x0) * 0.62, d = (L.z1 - L.z0) * 0.55;
  if (filler) {
    const H = { x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2 };
    const brick = Math.random() < 0.4;
    building(mb[brick ? 'brick' : 'stucco'], mb.roof, H, rand(6, 9), brick ? pick(['#f0e0d0', '#e0c8b8']) : pick(['#ffffff', '#f4ecd8', '#e8eef4']), 4);
    // a pool or a fountain out front
    if (Math.random() < 0.5) props.box(L.x0 + 1.5, 0.13, L.z0 + 1.5, L.x0 + 6.5, 0.16, L.z0 + 4.5, '#4ab8e8');
  }
  // hedge border and a few trees
  props.box(L.x0, 0.12, L.z0, L.x1, 0.9, L.z0 + 0.6, '#2e5a24'); addCol(L.x0, L.z0, L.x1, L.z0 + 0.6, 0.9);
  for (let i = 0; i < 2; i++) {
    const x = rand(L.x0 + 1, L.x1 - 1), z = rand(L.z1 - 3, L.z1 - 1);
    props.box(x - 0.2, 0.12, z - 0.2, x + 0.2, 2.2, z + 0.2, '#4a3422'); props.box(x - 1.3, 2, z - 1.3, x + 1.3, 3.6, z + 1.3, '#2e4a24');
    addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4);
  }
}
// the golf club's lots are fairways: grass, a flag, sand traps
function buildGolf(lots, props) {
  for (const L of lots) {
    props.box(L.x0, 0.13, L.z0, L.x1, 0.15, L.z1, '#4a9a3a');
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
    pizza: { w: 12, d: 10, h: 7, mat: 'brick', tint: '#e0c8b0', sign: ['PIZZA', '#c81e1e', '#ffe080'] },
    diner: { w: 16, d: 10, h: 6, mat: 'stucco', tint: '#e8e0d0', sign: ['DINER', '#1a8a9a', '#ffffff'] },
    taco: { w: 12, d: 10, h: 6, mat: 'stucco', tint: '#f0d890', sign: ['TACOS', '#2a8a3a', '#ffe040'] },
    hospital: { w: 30, d: 18, h: 16, mat: 'tower', tint: '#f0f0f4', sign: ['HOSPITAL', '#ffffff', '#d81e1e'] },
    loft: { w: 16, d: 12, h: 12, mat: 'brick', tint: '#b89888', sign: null },
    autobody: { w: 22, d: 14, h: 8, mat: 'stucco', tint: '#c0c0b8', sign: ['DOCKSIDE AUTO BODY', '#2a2a30', '#ff8a1a'] },
    depot: { w: 30, d: 20, h: 10, mat: 'stucco', tint: '#9aa0a8', sign: ['ARMORED TRANSPORT', '#1a3a2a', '#e8c030'] },
    pawn: { w: 14, d: 10, h: 7, mat: 'brick', tint: '#d8c0a0', sign: ['PAWN', '#1a1a1a', '#e8c030'] },
    nightclub: { w: 26, d: 16, h: 12, mat: 'glass', tint: '#3a2a4a', sign: ['NIGHTCLUB', '#0a0a14', '#ff3ad8'] },
    bank: { w: 28, d: 18, h: 14, mat: 'stucco', tint: '#f4f0e4', sign: ['FIRST BANK OF ' + NAMES.city, '#1a2a4a', '#e8c030'] },
    mansion: { w: 26, d: 18, h: 11, mat: 'stucco', tint: '#fff8ec', sign: null },
    golf: { w: 22, d: 14, h: 8, mat: 'brick', tint: '#f0e8d8', sign: ['GOLF CLUB', '#1a4a2a', '#ffffff'] },
    jewelry: { w: 16, d: 10, h: 8, mat: 'glass', tint: '#f4f4f8', sign: ['JEWELRY', '#0a0a14', '#e8c030'] },
    estate: { w: 26, d: 18, h: 10, mat: 'stucco', tint: '#f8f0e0', sign: null },
    // rob-only businesses
    barber: { w: 12, d: 10, h: 6, mat: 'brick', tint: '#e0c8c0', sign: ['BARBER', '#f4f4f4', '#c81e1e'] },
    nails: { w: 12, d: 10, h: 7, mat: 'glass', tint: '#fff0f8', sign: ['NAILS', '#ff6ab8', '#ffffff'] },
    phones: { w: 12, d: 10, h: 8, mat: 'tower', tint: '#e0e4ec', sign: ['PHONE REPAIR', '#1a2a4a', '#3ad8ff'] },
    liquor: { w: 12, d: 10, h: 6, mat: 'stucco', tint: '#b8b0a0', sign: ['LIQUOR', '#1a1a1a', '#ffd23a'] },
    tattoo: { w: 12, d: 10, h: 6, mat: 'brick', tint: '#a89890', sign: ['TATTOO', '#0a0a0a', '#ff3a3a'] },
    gas: { w: 14, d: 10, h: 5, mat: 'stucco', tint: '#e8e8e0', sign: ['GAS + GO', '#e81e1e', '#ffffff'] },
    motel: { w: 22, d: 10, h: 7, mat: 'stucco', tint: '#d8c8a0', sign: ['MOTEL · VACANCY', '#1a3a5a', '#ff8a3a'] },
    speedwash: { w: 18, d: 12, h: 6, mat: 'stucco', tint: '#f0e8a0', sign: ['SPEED WASH', '#e8c030', '#1a1a1a'] },
    checks: { w: 12, d: 10, h: 7, mat: 'stucco', tint: '#e8e8d8', sign: ['CHECKS CASHED', '#1a6a2a', '#ffffff'] },
    sneakers: { w: 16, d: 12, h: 9, mat: 'glass', tint: '#f4f4f4', sign: ['KICKS', '#0a0a0a', '#ffffff'] },
    sportsbar: { w: 18, d: 14, h: 7, mat: 'brick', tint: '#b89888', sign: ['SPORTS BAR', '#0a2a5a', '#ffd23a'] },
    dispensary: { w: 16, d: 12, h: 7, mat: 'stucco', tint: '#f4f8f0', sign: ['DISPENSARY', '#1a5a2a', '#c8ff8a'] },
    gold: { w: 12, d: 10, h: 8, mat: 'tower', tint: '#e8e0c8', sign: ['WE BUY GOLD', '#1a1a1a', '#e8c030'] },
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
  // parked facing the way traffic drives on that side (right-hand traffic: right of heading a is (-cos a, sin a))
  for (let i = 0; i <= NBX; i++) for (let j = 0; j < NBZ; j++) {   // N-S roads
    const c = roadX(i), m = blkCenterZ(j);
    for (const s of [-1, 1]) for (const o of [-12, 12]) if (Math.random() < 0.5) CITY.parking.push({ x: c + s * 5.6, z: m + o, a: s > 0 ? Math.PI : 0 });
  }
  for (let j = 0; j <= NBZ; j++) for (let i = 0; i < NBX; i++) {   // E-W roads
    const c = roadZ(j), m = blkCenterX(i);
    for (const s of [-1, 1]) for (const o of [-12, 12]) if (Math.random() < 0.5) CITY.parking.push({ x: m + o, z: c + s * 5.6, a: s > 0 ? Math.PI / 2 : -Math.PI / 2 });
  }
}
// buyers stand on sidewalk corners in both neighborhoods
function buildBuyers() {
  // core corners (Flats + Downtown), lots in the Docks, one in the Hills
  const corners = [[2, 3], [4, 4], [6, 4], [7, 5], [3, 0], [6, 1], [2, 2], [7, 3], [0, 0], [1, 1], [0, 4], [1, 5], [9, 3]];
  for (const [bx, bz] of corners) {
    const x0 = blkMinX(bx), z0 = blkMinZ(bz), hood = hoodOf(bx, bz);
    CITY.buyers.push({ x: x0 + 2.2, z: z0 + 2.2, hood, down: hood === 'down' });
  }
  // debtors for Collections: two in the Flats, one downtown
  const d = [[5, 5, 'n'], [7, 4, 'w'], [3, 2, 's']];
  for (const [bx, bz] of d) { const x0 = blkMinX(bx), z0 = blkMinZ(bz); CITY.debtors.push({ x: x0 + BLK / 2 + rand(-8, 8), z: bz < 3 ? z0 + BLK - 2 : z0 + 2 }); }
}
void irand; void PITCH; void HALFZ;
