// Home interiors: GO INSIDE puts you in a walk-around place that fits the home. There is no home menu:
// everything is an object you walk up to (safe = stash, closet = wardrobe, laptop = online jobs,
// board / burner = street jobs, supplier = shop, papers = property, bed = save, key box = garage).
// Each home has its own garage room with your stored cars parked in it; walk up to one and drive it out.
// The rooms are built once, far outside the city (like the store rooms).
import { THREE, R, MB, VC, TEX, tileTex, setInside, makeCar } from './gfx.js';
import { addCol, pushOut } from './city.js';
import { G, dist2, fmt$ } from './state.js';
import { HOMES, CARS } from './config.js';
import { Snd } from './audio.js';
import { toast } from './world.js';
import { In } from './input.js';

const fwd = a => [Math.sin(a), Math.cos(a)];
// light textures (the room colors tint them): plaster, brick, wood planks, carpet, concrete, tile
function ctex(w, h, draw) { const c = document.createElement('canvas'); c.width = w * 8; c.height = h * 8; const g = c.getContext('2d'); g.scale(8, 8); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
const noise = (g, w, h, n, cols) => { for (let i = 0; i < n * 12; i++) { g.fillStyle = cols[i % cols.length]; const s = 0.15 + Math.random() * 0.3; g.fillRect(Math.random() * w, Math.random() * h, s, s); } };
let HT = null;
function homeTex() {
  if (HT) return HT;
  HT = {
    plaster: ctex(32, 32, (g, w, h) => { g.fillStyle = '#f2f0ec'; g.fillRect(0, 0, w, h); noise(g, w, h, 90, ['#e6e3dc', '#faf8f4']); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 29, w, 3); }),
    brick: ctex(32, 32, (g, w, h) => { g.fillStyle = '#d8d0c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4ece4'; for (let y = 0; y < 4; y++) for (let x = -1; x < 3; x++) g.fillRect(x * 16 + (y % 2) * 8 + 1, y * 8 + 1, 14, 6); noise(g, w, h, 120, ['#e0d4c8', '#c8bcb0']); }),
    wood: ctex(32, 32, (g, w, h) => { g.fillStyle = '#f0e6d8'; g.fillRect(0, 0, w, h); for (let x = 0; x < 4; x++) { g.fillStyle = ['#ece0d0', '#f6ecde', '#e6d8c6', '#f2e8da'][x]; g.fillRect(x * 8, 0, 7, h); g.fillStyle = 'rgba(80,50,20,.25)'; g.fillRect(x * 8 + 7, 0, 1, h); g.fillRect(x * 8, (x * 11) % 32, 7, 1); } noise(g, w, h, 60, ['rgba(120,80,40,.15)']); }),
    carpet: ctex(32, 32, (g, w, h) => { g.fillStyle = '#eeeeee'; g.fillRect(0, 0, w, h); noise(g, w, h, 400, ['#e2e2e2', '#f8f8f8', '#dadada']); }),
    concrete: ctex(32, 32, (g, w, h) => { g.fillStyle = '#e4e4e2'; g.fillRect(0, 0, w, h); noise(g, w, h, 220, ['#d4d4d2', '#eeeeec', '#cacac8']); g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); }),
    tile: tileTex(),
    marble: ctex(32, 32, (g, w, h) => { g.fillStyle = '#f8f8f8'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,120,130,.25)'; g.beginPath(); g.moveTo(0, 6); g.bezierCurveTo(10, 12, 20, 2, 32, 14); g.moveTo(4, 32); g.bezierCurveTo(12, 20, 22, 30, 32, 22); g.stroke(); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); }),
  };
  return HT;
}
// which floor / wall texture a room gets (by home, unless the room says)
const FLOOR = { crashpad: 'concrete', studio: 'wood', loft: 'concrete', rowhouse: 'wood', penthouse: 'marble', mansion: 'marble' };
const WALLT = { loft: 'brick' };
// helpers for the layouts below: rooms [x0, z0, x1, z1, floor, wall, opts], doors [x, z, width]
const RM = (x0, z0, x1, z1, floor, wall, o = {}) => Object.assign({ x0, z0, x1, z1, floor, wall }, o);

// ---------------------------------------------------------------- the layouts (local units; the front door is on the +z side)
// furniture: [type, x0, z0, x1, z1, color?]   objects: [action, x, z, facing?] (where you stand to use it)
export const HOME3D = {
  // one grimy room: a mattress on the floor, milk crates, a clothes rack
  crashpad: {
    ox: 3000, h: 3.4, dim: true, name: 'CRASH PAD',
    rooms: [RM(-5, -4, 5, 4, '#8a8478', '#b8a88c'), RM(-12, -4, -5, 4, '#4a4a4e', '#7a7a80', { garage: true })],
    doors: [[0, 4, 2, 'front'], [-5, 1.6, 1.8]],
    furn: [['mattress', -4.6, -3.8, -2.2, -0.8, '#8a8a7a'], ['crate', 2.6, -3.8, 3.6, -3], ['laptop', 2.8, -3.7, 3.4, -3.2], ['crate', 4, 0.4, 4.8, 1.2], ['phone', 4.2, 0.6, 4.6, 1],
      ['rack', -4.8, 1.4, -4.2, 3.4], ['lockbox', -2, -3.8, -1.4, -3.3], ['papers', 0.4, -3.8, 1.6, -3.1], ['duffel', 3.4, 2.4, 4.6, 3.4], ['rug', -1.5, -1.5, 1.5, 1.5, '#5a3a2a'], ['bulb', 0, 0, 0, 0]],
    obj: [['stash', -1.7, -2.6], ['closet', -3.4, 2.4, Math.PI / 2], ['laptop', 3.1, -2.1], ['board', 3.3, 0.8, 'BURNER PHONE (STREET JOBS)'], ['property', 1, -2.3, 'OLD NEWSPAPERS (PROPERTY + MARKET)'], ['shop', 3.2, 2.9, 'SUPPLIER\'S DUFFEL BAG (SHOP)'], ['bed', -3.4, -0.1, 'CRASH ON THE MATTRESS (SAVE GAME)'], ['garage', -11, -3, 'KEY HOOK (GARAGE)']],
  },
  // a studio: one room with a bed, a couch and a TV, a kitchenette and a little bathroom
  studio: {
    ox: 3200, h: 3.6, name: 'LA SIERRA STUDIO',
    rooms: [RM(-7, -5, 7, 5, '#8a7058', '#e8e0d0'), RM(3, -5, 7, -1, '#d8dde0', '#c8d8e0', { ft: 'tile' }), RM(-15.4, -5, -7, 5, '#4a4a4e', '#8a8a90', { garage: true })],
    doors: [[0, 5, 2, 'front'], [3, -3, 1.4], [-7, 0, 2]],
    // a clear walk in from the door; bed + desk along the back, the couch and TV off to the left, kitchen on the right wall
    furn: [['bed', -6.4, -4.7, -3.6, -2, '#3a5a8a'], ['safe', -3.2, -4.8, -2.4, -4.2], ['desk', -1.2, -4.8, 2.8, -3.8], ['laptop', -0.8, -4.6, 0, -4.1], ['papers', 1.8, -4.6, 2.4, -4.1],
      ['tv', -5, -1.4, -3, -1], ['rug', -5.6, -0.6, -2.4, 1.6, '#7a3a3a'], ['couch', -5.6, 1.8, -2.4, 2.8, '#5a4a7a'],
      ['board', -5.2, 4.85, -3.6, 4.95], ['crate', -6.7, 3.8, -5.7, 4.7], ['duffel', -6.6, 3.9, -5.8, 4.6],
      ['counter', 6.1, 0.8, 6.85, 3.6], ['fridge', 6, 3.8, 6.85, 4.8], ['closet', 3.4, -0.85, 5.8, -0.3], ['plant', 6.1, -0.8, 6.7, -0.2],
      ['toilet', 5.8, -4.6, 6.6, -3.8], ['sink', 3.4, -4.8, 4.6, -4.3]],
    obj: [['stash', -2.8, -3.4], ['closet', 4.6, 0.6, 0], ['laptop', -0.4, -3.1], ['property', 2.1, -3.1, 'NEWSPAPER (PROPERTY + MARKET)'], ['board', -4.4, 4.1, 'CORKBOARD (STREET JOBS)'], ['shop', -6.2, 3.1, 'SUPPLIER\'S BAG (SHOP)'], ['bed', -5, -1.4], ['tv', -4, 1.2], ['garage', -14.8, -4.4]],
  },
  // a docks loft: one big brick-and-concrete space, big windows, a pool table and a trophy wall
  loft: {
    ox: 3400, h: 4.6, name: 'HUNTER PARK LOFT',
    rooms: [RM(-10, -7, 10, 7, '#6a6a6e', '#8a4a3a', { windows: 'n' }), RM(-18.4, -7, -10, 7, '#4a4a4e', '#7a5a4a', { garage: true })],
    doors: [[0, 7, 2.2, 'front'], [-10, 3, 2.2]],
    furn: [['platform', -9.6, -6.6, -5, -3], ['bed', -8.8, -6.4, -6.2, -3.4, '#2a2a30'], ['rack', -9.6, -1.6, -9, 1.4], ['desk', -4, -6.7, 1, -5.8], ['laptop', -3.4, -6.6, -2.6, -6.1], ['papers', 0.1, -6.6, 0.8, -6.1],
      ['couch', -4, 0.6, 0, 1.6, '#3a3a40'], ['couch', 0.6, -2, 1.6, 0.6, '#3a3a40'], ['tv', -3, -3.2, -1, -2.8], ['rug', -4.6, -2.4, 0.4, 0.4, '#2a4a6a'],
      ['pooltable', 3, 2, 6.6, 4], ['counter', 4.6, -6.7, 9.6, -5.9], ['fridge', 8.6, -5.8, 9.6, -4.9], ['safe', 9, 0, 9.7, 1], ['trophy', 9.85, -4, 9.95, -1],
      ['board', 2.4, 6.85, 4, 6.95], ['crate', -9.4, 5.4, -8.2, 6.6], ['duffel', -9.3, 5.5, -8.3, 6.5], ['plant', 8.8, 5.8, 9.6, 6.6], ['bulb', -6, 0, 0, 0], ['bulb', 5, 0, 0, 0]],
    obj: [['stash', 8.4, 0.5], ['closet', -8.2, 0, Math.PI / 2], ['laptop', -3, -5], ['property', 0.45, -5, 'PAPERS ON THE DESK (PROPERTY + MARKET)'], ['board', 3.2, 6, 'CORKBOARD (STREET JOBS)'], ['shop', -7.6, 6, 'SUPPLIER\'S BAG (SHOP)'], ['bed', -5.4, -4.8], ['tv', -2, 0], ['pool', 4.8, 1.2], ['trophy', 9, -2.5], ['garage', -17.8, -6.4]],
  },
  // a rowhouse: living room up front, a kitchen and a bedroom in back
  rowhouse: {
    ox: 3600, h: 3.8, name: 'LA SIERRA ROWHOUSE',
    rooms: [RM(-8, 0, 8, 8, '#7a5a3a', '#d8c8a0'), RM(0, -8, 8, 0, '#c8c4b8', '#e8e8d8', { ft: 'tile' }), RM(-8, -8, 0, 0, '#5a4a6a', '#a8b8c8', { ft: 'carpet' }), RM(-20, -8, -8, 4, '#4a4a4e', '#8a8a90', { garage: true })],
    doors: [[0, 8, 2, 'front'], [-4, 0, 1.6], [4, 0, 1.6], [-8, 2, 2]],
    furn: [['couch', -6.8, 5.6, -2.8, 6.6, '#6a3a2a'], ['tv', -5.8, 1.2, -3.8, 1.6], ['rug', -7, 2.4, -2.6, 5, '#8a6a3a'], ['pooltable', 2.6, 3.2, 6.2, 5.2], ['trophy', 7.85, 2, 7.95, 6],
      ['board', 1.4, 7.85, 2.6, 7.95], ['crate', 6.4, 6.6, 7.6, 7.6], ['duffel', 6.5, 6.7, 7.5, 7.5], ['plant', -7.6, 7, -7, 7.6],
      ['counter', 1, -7.8, 7.8, -7], ['fridge', 7, -6.8, 7.8, -5.8], ['table', 2.6, -4, 5.4, -2.2], ['papers', 3.4, -3.4, 4.4, -2.8],
      ['bed', -7.6, -7.6, -4.6, -4.2, '#8a2a3a'], ['closet', -7.8, -2.8, -7.2, -0.4], ['desk', -3, -7.8, -0.4, -7], ['laptop', -2, -7.7, -1.2, -7.2], ['safe', -1.2, -2, -0.4, -1.2]],
    obj: [['stash', -1.9, -1.6], ['closet', -6.4, -1.6, Math.PI / 2], ['laptop', -1.6, -6], ['property', 3.9, -1.4, 'PAPERS ON THE TABLE (PROPERTY + MARKET)'], ['board', 2, 7, 'CORKBOARD (STREET JOBS)'], ['shop', 6.2, 6.2, 'SUPPLIER\'S BAG (SHOP)'], ['bed', -4, -5.8], ['tv', -4.8, 4.8], ['pool', 4.4, 2.4], ['trophy', 7, 4], ['garage', -19.2, -7.2]],
  },
  // a downtown penthouse: a huge glass-walled great room, a balcony over the city, bedroom and gym
  penthouse: {
    ox: 3800, h: 4.4, name: 'DOWNTOWN PENTHOUSE', sky: true,
    rooms: [RM(-13, -9, 5, 9, '#e8e8ec', '#f4f4f8', { windows: 'nw' }), RM(5, -9, 13, 1, '#3a3a44', '#e0e0e8', { windows: 'n', ft: 'carpet' }), RM(5, 1, 13, 9, '#4a4a54', '#d8dce4', { ft: 'concrete' }),
      RM(-13, -15, 5, -9, '#8a6a4a', null, { open: true }), RM(-25.2, -9, -13, 7, '#3a3a40', '#6a6a74', { garage: true })],
    doors: [[0, 9, 2.4, 'front'], [5, -4, 1.8], [5, 5, 1.8], [-4, -9, 3], [-13, 0, 2.6]],
    furn: [['couch', -10, -2, -5, -1, '#e8e8f0'], ['couch', -11.4, -6, -10.4, -2.4, '#e8e8f0'], ['tv', -8.6, -7.4, -6, -7], ['rug', -10.6, -6.6, -4.6, -2.4, '#2a2a3a'],
      ['pooltable', -3, 3, 0.6, 5], ['bar', 1, -2, 4.4, -1.2], ['counter', -12.8, 6.6, -6, 7.4], ['fridge', -12.8, 5.4, -11.8, 6.4], ['table', -10, 2.6, -6.6, 4.4], ['papers', -9, 3.2, -7.8, 3.8], ['trophy', 4.85, -2.6, 4.95, 3.8],
      ['board', 1.6, 8.85, 3.4, 8.95], ['crate', -12.6, 7.8, -11.4, 8.8], ['duffel', -12.5, 7.9, -11.5, 8.7], ['plant', 3.8, 7.8, 4.6, 8.6], ['plant', -12.6, -8.6, -11.8, -7.8],
      ['bed', 9, -8.6, 12.6, -5, '#1a1a24'], ['closet', 12.2, -3.6, 12.8, -0.6], ['desk', 5.6, -8.8, 8.4, -8], ['laptop', 6.4, -8.7, 7.2, -8.2], ['safe', 5.4, 0, 6.2, 0.8],
      ['gym', 7, 5.6, 10, 7], ['treadmill', 11, 2, 12.6, 4.6], ['weights', 6, 2, 7.6, 2.8],
      ['loungers', -10, -14, -6, -12], ['plant', 2.6, -14.4, 3.6, -13.4], ['skyline', 0, 0, 0, 0]],
    obj: [['stash', 6.6, 0.4], ['closet', 11, -2.1, -Math.PI / 2], ['laptop', 6.8, -7], ['property', -8.4, 1.8, 'PAPERS ON THE TABLE (PROPERTY + MARKET)'], ['board', 2.5, 8, 'CORKBOARD (STREET JOBS)'], ['shop', -11, 8, 'SUPPLIER\'S BAG (SHOP)'], ['bed', 9, -4.2], ['tv', -7.4, -0.2], ['pool', -1.2, 2.2], ['trophy', 4, 0.6], ['gym', 8.5, 4.8], ['garage', -24.4, -8.2]],
  },
  // a hills mansion: nine rooms around a foyer, an indoor pool, a gym, a game room and a ten-car garage
  mansion: {
    ox: 4100, h: 5, name: 'CANYON CREST MANSION',
    rooms: [RM(-7, 5, 7, 15, '#e8dcc0', '#f4ecd8'), RM(-21, 5, -7, 15, '#9a6a3a', '#e8dcc8', { ft: 'wood' }), RM(7, 5, 21, 15, '#d8d4cc', '#f0ece4'),
      RM(-21, -5, -7, 5, '#3a2a4a', '#6a5a7a', { ft: 'carpet' }), RM(-7, -5, 7, 5, '#e8dcc0', '#f4ecd8'), RM(7, -5, 21, 5, '#7a3a3a', '#e8d8d0', { ft: 'carpet' }),
      RM(-21, -15, -7, -5, '#4a4a50', '#c8ccd4', { ft: 'concrete' }), RM(-7, -15, 7, -5, '#d8eef4', '#e8f4f8', { windows: 'n', ft: 'tile' }), RM(7, -15, 21, -5, '#8a5a2a', '#d8c8a8', { ft: 'wood' }),
      RM(-40.4, -5, -21, 10.8, '#3a3a40', '#8a8a94', { garage: true })],
    doors: [[0, 15, 2.6, 'front'], [-7, 10, 2.2], [7, 10, 2.2], [0, 5, 3], [-7, 0, 2.2], [7, 0, 2.2], [0, -5, 3], [-7, -10, 2.2], [7, -10, 2.2], [-21, 8, 2.6]],
    furn: [
      // foyer
      ['rug', -3, 7, 3, 13, '#8a1a2a'], ['plant', -6.4, 14, -5.6, 14.6], ['plant', 5.6, 14, 6.4, 14.6], ['board', 3.4, 14.85, 5, 14.95], ['table', -6.6, 6.2, -5, 8], ['phone', -6.2, 6.8, -5.6, 7.4],
      // living room
      ['couch', -19, 11, -14, 12, '#e8e0d0'], ['couch', -20.4, 7, -19.4, 10.6, '#e8e0d0'], ['tv', -17.6, 5.6, -15, 6], ['rug', -19.6, 7, -13.6, 10.6, '#2a3a5a'], ['plant', -20.6, 14, -19.8, 14.8], ['art', -14, 14.9, -11, 14.95],
      // kitchen / dining
      ['counter', 8, 14.2, 20.6, 14.9], ['fridge', 19.6, 12.6, 20.6, 14], ['table', 10, 7.6, 17, 10.4], ['papers', 12.6, 8.4, 14, 9.2],
      // game room
      ['pooltable', -17, -2, -12.6, 0.4], ['bar', -20.6, -4.6, -19.6, 2], ['tv', -11, 4.4, -8.6, 4.8], ['couch', -11, 0.6, -8, 1.6, '#5a2a6a'],
      // atrium: the trophy wall
      ['trophy', -5.4, -4.95, -1.8, -4.85], ['trophy', 1.8, -4.95, 5.4, -4.85], ['plant', -6.4, -4.4, -5.6, -3.6], ['plant', 5.6, -4.4, 6.4, -3.6], ['art', -6.95, 1.6, -6.85, 4], ['art', 6.85, -4, 6.95, -1.6],
      // master bedroom
      ['bed', 16, -4.4, 20.4, -0.4, '#c8a040'], ['closet', 20.2, 1, 20.8, 4.6], ['safe', 8, 3.8, 9, 4.6], ['rug', 13, -3, 17, 2, '#e8e0d0'], ['plant', 7.6, -4.6, 8.4, -3.8],
      // gym
      ['gym', -16, -13, -12, -11], ['treadmill', -20.4, -14, -18.6, -10.6], ['weights', -10, -14.6, -8, -13.6], ['mirror', -20.95, -9, -20.85, -6],
      // indoor pool
      ['pool', -5, -13.4, 5, -7], ['loungers', -6.6, -13, -5.6, -9], ['loungers', 5.6, -13, 6.6, -9],
      // office
      ['desk', 11, -14.6, 15, -13.4], ['laptop', 12.4, -14.4, 13.4, -13.8], ['shelf', 20.2, -14, 20.8, -6], ['crate', 8, -14.4, 9.2, -13.2], ['duffel', 8.1, -14.3, 9.1, -13.3], ['art', 14, -5.15, 17, -5.05]],
    obj: [['stash', 8.5, 2.6], ['closet', 19, 2.8, -Math.PI / 2], ['laptop', 12.9, -12.2], ['property', 13.3, 11.2, 'PAPERS ON THE TABLE (PROPERTY + MARKET)'], ['board', 4.2, 14, 'CORKBOARD (STREET JOBS)'], ['shop', 9.8, -12.4, 'SUPPLIER\'S BAG (SHOP)'], ['bed', 15, -2.4],
      ['tv', -16.4, 9], ['tv', -9.8, 2.4], ['pool', -14.8, 1.4], ['trophy', 0, -3.8], ['gym', -14, -9.8], ['swim', 0, -6.2], ['garage', -39.6, -4.2]],
  },
};

// ---------------------------------------------------------------- building
export function buildHomes() {
  const T = homeTex(), mats = {};
  const mat = k => mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ map: T[k], vertexColors: true }));
  for (const id in HOME3D) {
    const H = HOME3D[id], ox = H.ox, oz = 0, h = H.h, t = 0.25;
    const fbs = {}, wb = new MB(), pb = new MB();
    const fbOf = k => fbs[k] || (fbs[k] = new MB());
    H.slots = [];
    // a wall along one side of a room, with gaps wherever a door sits on that line
    const onLine = (d, horiz, v, a, b) => horiz ? Math.abs(d[1] - v) < 0.01 && d[0] > a && d[0] < b : Math.abs(d[0] - v) < 0.01 && d[1] > a && d[1] < b;
    // Each room builds only the half of a wall on its own side (side +1 = the room is past the line, -1 = before it), in its
    // own color. Two rooms sharing a wall used to draw the same box twice in two colors, which flickered (z-fighting).
    // A room tucked inside another (the studio bathroom) claims its stretch first; the bigger room skips what's taken.
    const taken = {};
    const wall = (horiz, v, a, b, col, hh, glass, side) => {
      const key = (horiz ? 'h' : 'v') + v.toFixed(2) + side;
      // cut out what a smaller room already built on this line, this side
      let parts = [[a, b]];
      for (const [c0, c1] of (taken[key] || [])) parts = parts.flatMap(([p0, p1]) => c1 <= p0 || c0 >= p1 ? [[p0, p1]] : [[p0, c0], [c1, p1]].filter(([u, w]) => w - u > 0.01));
      (taken[key] = taken[key] || []).push([a, b]);
      for (const [pa, pb2] of parts) wallRun(horiz, v, pa, pb2, col, hh, glass, side);
    };
    const wallRun = (horiz, v, a, b, col, hh, glass, side) => {
      const gaps = H.doors.filter(d => onLine(d, horiz, v, a - 0.5, b + 0.5)).map(d => [(horiz ? d[0] : d[1]) - d[2] / 2, (horiz ? d[0] : d[1]) + d[2] / 2]).sort((p, q) => p[0] - q[0]);
      const w0 = side > 0 ? v : v - t / 2, w1 = side > 0 ? v + t / 2 : v;
      let s = a;
      for (const [g0, g1] of gaps.concat([[b, b]])) {
        if (Math.min(g0, b) > s + 0.01) {
          const e = Math.min(g0, b);
          const [x0, z0, x1, z1] = horiz ? [s, w0, e, w1] : [w0, s, w1, e];
          if (glass) { pb.box(ox + x0, 0, oz + z0, ox + x1, 0.5, oz + z1, '#2a2a30'); pb.box(ox + x0, 0.5, oz + z0, ox + x1, hh, oz + z1, H.sky ? '#1a2a48' : '#7aa8d0'); for (let q = (horiz ? x0 : z0) + 2; q < (horiz ? x1 : z1); q += 2.5) pb.box(ox + (horiz ? q - 0.06 : x0 - 0.02), 0.5, oz + (horiz ? z0 - 0.02 : q - 0.06), ox + (horiz ? q + 0.06 : x1 + 0.02), hh, oz + (horiz ? z1 + 0.02 : q + 0.06), '#d8d8e0'); }
          else wb.box(ox + x0, 0, oz + z0, ox + x1, hh, oz + z1, col, 4);
          addCol(ox + x0, oz + z0, ox + x1, oz + z1, hh);
        }
        s = Math.max(s, g1);
      }
    };
    // walls: smallest rooms first, so a room inside another keeps its own walls
    H.rooms.map((r, ri) => [r, ri]).sort((p, q) => (p[0].x1 - p[0].x0) * (p[0].z1 - p[0].z0) - (q[0].x1 - q[0].x0) * (q[0].z1 - q[0].z0)).forEach(([r]) => {
      const hh = r.open ? 1.1 : h, col = r.wall || '#c8c8d0', win = r.windows || '';
      wall(true, r.z0, r.x0, r.x1, col, hh, win.includes('n'), 1);
      wall(true, r.z1, r.x0, r.x1, col, hh, false, -1);
      wall(false, r.x0, r.z0, r.z1, col, hh, win.includes('w'), 1);
      wall(false, r.x1, r.z0, r.z1, col, hh, false, -1);
    });
    H.rooms.forEach((r, ri) => {
      fbOf(r.ft || (r.garage ? 'concrete' : r.open ? 'wood' : FLOOR[id])).flat(ox + r.x0, oz + r.z0, ox + r.x1, oz + r.z1, 0.002 + ri * 0.005, r.floor, r.garage ? 4 : r.ft === 'carpet' ? 1 : 2);
      if (!r.open) {
        pb.box(ox + r.x0, h - ri * 0.005, oz + r.z0, ox + r.x1, h + 0.15, oz + r.z1, '#d8d4c8', 0, 'b');
        if (!H.dim) for (let x = r.x0 + 2.5; x < r.x1 - 1; x += 5) for (let z = r.z0 + 2; z < r.z1 - 1; z += 4) pb.box(ox + x - 0.7, h - 0.05, oz + z - 0.25, ox + x + 0.7, h - 0.01, oz + z + 0.25, '#fffbe8', 0, 'b');
      }
      if (r.garage) garageSlots(H, r);
    });
    // the front door: a dark doorway with a frame
    const fd = H.doors.find(d => d[3] === 'front'); H.front = fd;
    pb.box(ox + fd[0] - fd[2] / 2, 0, oz + fd[1] + 0.13, ox + fd[0] + fd[2] / 2, 2.6, oz + fd[1] + 0.16, '#0a0c12', 0, 'n');
    pb.box(ox + fd[0] - fd[2] / 2 - 0.15, 2.6, oz + fd[1] - 0.14, ox + fd[0] + fd[2] / 2 + 0.15, 2.8, oz + fd[1] + 0.14, '#3a3e46');
    addCol(ox + fd[0] - fd[2] / 2, oz + fd[1] + 0.13, ox + fd[0] + fd[2] / 2, oz + fd[1] + 0.3, 2.6);
    for (const f of H.furn) furniture(pb, ox, oz, H, f);
    for (const s of H.slots) { pb.box(ox + s.x - 1.5, 0.004, oz + s.z - 2.9, ox + s.x - 1.4, 0.01, oz + s.z + 2.9, '#e8e8e0'); pb.box(ox + s.x + 1.4, 0.004, oz + s.z - 2.9, ox + s.x + 1.5, 0.01, oz + s.z + 2.9, '#e8e8e0'); }
    for (const k in fbs) { const m = new THREE.Mesh(fbs[k].geo(), mat(k)); m.receiveShadow = true; R.scene.add(m); }
    R.scene.add(new THREE.Mesh(wb.geo(), mat(WALLT[id] || 'plaster')), Object.assign(new THREE.Mesh(pb.geo(), VC), { receiveShadow: true }));
  }
}
// car spots: one row along the back wall facing out, a second row along the front if there are more
function garageSlots(H, r) {
  const cap = HOMES[Object.keys(HOME3D).find(k => HOME3D[k] === H)].garage, per = Math.max(1, Math.floor((r.x1 - r.x0 - 1) / 3.6)), rows = Math.ceil(cap / per);
  for (let i = 0; i < cap; i++) {
    const row = Math.floor(i / per), col = i % per, inRow = Math.min(per, cap - row * per), x = (r.x0 + r.x1) / 2 + (col - (inRow - 1) / 2) * 3.6;
    const z = row === 0 ? r.z0 + 3.4 : r.z1 - 3.4;
    H.slots.push({ x, z, a: row === 0 ? 0 : Math.PI });
  }
  void rows;
}
function furniture(pb, ox, oz, H, [type, a0, b0, a1, b1, col]) {
  const X0 = ox + a0, Z0 = oz + b0, X1 = ox + a1, Z1 = oz + b1, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, alongX = a1 - a0 >= b1 - b0;
  const box = (x0, y0, z0, x1, y1, z1, c) => pb.box(x0, y0, z0, x1, y1, z1, c);
  const col1 = (hgt) => addCol(X0, Z0, X1, Z1, hgt);
  switch (type) {
    case 'mattress': box(X0, 0, Z0, X1, 0.28, Z1, col); box(X0 + 0.1, 0.28, Z0 + 0.1, X0 + 0.9, 0.42, Z0 + 0.7, '#e8e8e0'); box(X0 + 0.9, 0.28, Z0 + 0.6, X1 - 0.2, 0.34, Z1 - 0.3, '#5a6a8a'); col1(0.4); break;
    case 'bed': box(X0, 0, Z0, X1, 0.5, Z1, '#3a2a1e'); box(X0 + 0.05, 0.5, Z0 + 0.05, X1 - 0.05, 0.75, Z1 - 0.05, '#e8e8e0'); box(X0 + 0.05, 0.75, Z0 + 0.8, X1 - 0.05, 0.82, Z1 - 0.05, col || '#3a5a8a');
      box(X0 + 0.25, 0.75, Z0 + 0.15, cx - 0.1, 0.92, Z0 + 0.7, '#f4f4f0'); box(cx + 0.1, 0.75, Z0 + 0.15, X1 - 0.25, 0.92, Z0 + 0.7, '#f4f4f0'); box(X0, 0, Z0 - 0.12, X1, 1.4, Z0, '#3a2a1e'); col1(0.9); break;
    case 'platform': box(X0, 0, Z0, X1, 0.25, Z1, '#4a3a2e'); break;
    case 'crate': box(X0, 0, Z0, X1, 0.7, Z1, '#8a6a3a'); for (let y = 0.15; y < 0.7; y += 0.25) box(X0 - 0.01, y, Z0 - 0.01, X1 + 0.01, y + 0.05, Z1 + 0.01, '#6a4a2a'); col1(0.7); break;
    case 'laptop': { const y = H.furn.some(f => f[0] === 'crate' && f[1] <= a0 && f[3] >= a1 && f[2] <= b0 && f[4] >= b1) ? 0.7 : 0.78; box(X0, y, Z0, X1, y + 0.04, Z1, '#2a2a30'); box(X0, y + 0.04, Z0, X1, y + 0.4, Z0 + 0.04, '#2a2a30'); box(X0 + 0.05, y + 0.08, Z0 + 0.04, X1 - 0.05, y + 0.36, Z0 + 0.05, '#4ad0ff'); break; }
    case 'phone': { const y = H.furn.some(f => f[0] === 'crate' && f[1] <= a0 && f[3] >= a1 && f[2] <= b0 && f[4] >= b1) ? 0.7 : 0.8; box(X0 + 0.1, y, Z0 + 0.1, X1 - 0.1, y + 0.05, Z1 - 0.1, '#1a1a1e'); box(X0 + 0.14, y + 0.05, Z0 + 0.14, X1 - 0.14, y + 0.055, Z1 - 0.14, '#3ad87a'); break; }
    case 'rack': box(X0, 0, Z0, X0 + 0.06, 1.7, Z0 + 0.06, '#c8c8d0'); box(X0, 0, Z1 - 0.06, X0 + 0.06, 1.7, Z1, '#c8c8d0'); box(X0, 1.64, Z0, X0 + 0.06, 1.7, Z1, '#c8c8d0');
      for (let z = Z0 + 0.2, i = 0; z < Z1 - 0.2; z += 0.32, i++) box(X0 - 0.2, 0.7, z, X0 + 0.26, 1.6, z + 0.22, ['#c81e1e', '#2a2a30', '#e8e8e8', '#2a6ab8', '#e8c030'][i % 5]); col1(1.7); break;
    case 'closet': box(X0, 0, Z0, X1, 2.3, Z1, '#6a4a2e'); box(alongX ? X0 : X1, 0.1, Z0 + 0.05, alongX ? X1 : X1 + 0.02, 2.2, Z1 - 0.05, '#7a5a3a'); box(alongX ? cx - 0.02 : X1 + 0.02, 1, alongX ? Z1 : cz - 0.15, alongX ? cx + 0.02 : X1 + 0.06, 1.3, alongX ? Z1 + 0.04 : cz + 0.15, '#c8a040'); col1(2.3); break;
    case 'lockbox': box(X0, 0, Z0, X1, 0.35, Z1, '#3a3a40'); box(cx - 0.05, 0.15, Z1, cx + 0.05, 0.25, Z1 + 0.03, '#c8c8d0'); col1(0.35); break;
    case 'safe': {   // the door faces where you stand to use it (the stash spot), not whichever side happens to be +z
      box(X0, 0, Z0, X1, 1.1, Z1, '#3a3e46');
      const st = H.obj.find(o => o[0] === 'stash'), dx = st ? ox + st[1] - cx : 0, dz = st ? oz + st[2] - cz : 1;
      if (Math.abs(dx) > Math.abs(dz)) { const F = dx > 0 ? X1 : X0, s1 = dx > 0 ? 1 : -1;
        box(Math.min(F, F + 0.03 * s1), 0.08, Z0 + 0.08, Math.max(F, F + 0.03 * s1), 1.02, Z1 - 0.08, '#4a4e56'); box(Math.min(F + 0.03 * s1, F + 0.07 * s1), 0.5, cz - 0.1, Math.max(F + 0.03 * s1, F + 0.07 * s1), 0.7, cz + 0.1, '#c8c8d0');
      } else { const F = dz > 0 ? Z1 : Z0, s1 = dz > 0 ? 1 : -1;
        box(X0 + 0.08, 0.08, Math.min(F, F + 0.03 * s1), X1 - 0.08, 1.02, Math.max(F, F + 0.03 * s1), '#4a4e56'); box(cx - 0.1, 0.5, Math.min(F + 0.03 * s1, F + 0.07 * s1), cx + 0.1, 0.7, Math.max(F + 0.03 * s1, F + 0.07 * s1), '#c8c8d0');
      }
      col1(1.1); break; }
    case 'papers': { const y = H.furn.some(f => (f[0] === 'desk' || f[0] === 'table') && f[1] <= a0 && f[3] >= a1 && f[2] <= b0 && f[4] >= b1) ? 0.8 : 0; box(X0, y, Z0, X1, y + 0.08, Z1, '#e8e4d8'); box(X0 + 0.1, y + 0.08, Z0 + 0.1, cx, y + 0.09, Z1 - 0.1, '#3a3a3a'); break; }
    case 'duffel': box(X0, 0.7, Z0, X1, 1.1, Z1, '#2a3a2a'); box(X0 + 0.1, 1.1, cz - 0.05, X1 - 0.1, 1.16, cz + 0.05, '#1a1a1a'); break;
    case 'rug': box(X0, 0.006, Z0, X1, 0.02, Z1, col || '#7a3a3a'); break;
    case 'bulb': break;
    case 'desk': box(X0, 0.74, Z0, X1, 0.8, Z1, '#5a3a24'); box(X0, 0, Z0, X0 + 0.08, 0.74, Z1, '#4a2e1e'); box(X1 - 0.08, 0, Z0, X1, 0.74, Z1, '#4a2e1e'); col1(0.8); break;
    case 'table': box(X0, 0.72, Z0, X1, 0.8, Z1, '#6a4a2e'); for (const [lx, lz] of [[X0 + 0.15, Z0 + 0.15], [X1 - 0.25, Z0 + 0.15], [X0 + 0.15, Z1 - 0.25], [X1 - 0.25, Z1 - 0.25]]) box(lx, 0, lz, lx + 0.1, 0.72, lz + 0.1, '#3a3a40'); col1(0.8); break;
    case 'couch': box(X0, 0, Z0, X1, 0.48, Z1, col); if (alongX) box(X0, 0.48, Z1 - 0.28, X1, 1.0, Z1, col); else box(X0, 0.48, Z0, X0 + 0.28, 1.0, Z1, col); col1(0.6); break;
    case 'tv': box(cx - (X1 - X0) / 2 * 0.9, 0, Z0, cx + (X1 - X0) / 2 * 0.9, 0.5, Z1, '#2a2a30'); box(X0, 0.6, cz - 0.04, X1, 0.6 + (X1 - X0) * 0.56, cz + 0.04, '#0a0a0e'); box(X0 + 0.06, 0.66, cz + 0.04, X1 - 0.06, 0.54 + (X1 - X0) * 0.56, cz + 0.06, '#1a2a4a'); col1(0.5); break;
    case 'counter': box(X0, 0, Z0, X1, 0.92, Z1, '#e8e8ec'); box(X0 - 0.03, 0.92, Z0 - 0.03, X1 + 0.03, 0.98, Z1 + 0.03, '#3a3a40'); col1(1); break;
    case 'fridge': box(X0, 0, Z0, X1, 1.9, Z1, '#d8dce4'); box(X0 + 0.1, 1.2, Z0 - 0.02, X0 + 0.16, 1.7, Z0, '#8a8a90'); col1(1.9); break;
    case 'board': box(X0, 1.1, Z0, X1, 2.1, Z1, '#8a6a3a'); for (let i = 0; i < 5; i++) box(X0 + 0.15 + i * (X1 - X0 - 0.3) / 5, 1.3 + (i % 2) * 0.35, Z0 - 0.02, X0 + 0.15 + i * (X1 - X0 - 0.3) / 5 + 0.22, 1.6 + (i % 2) * 0.35, Z0, ['#f4f0d8', '#ffd23a', '#f4f0d8', '#ff8a8a', '#f4f0d8'][i]); break;
    case 'toilet': box(X0, 0, Z0, X1, 0.45, Z1, '#f4f4f8'); box(X0, 0.45, Z0, X1, 0.9, Z0 + 0.2, '#f4f4f8'); col1(0.5); break;
    case 'sink': box(X0, 0, Z0, X1, 0.86, Z1, '#e8e8ec'); box(X0 + 0.1, 0.86, Z0 + 0.05, X1 - 0.1, 0.88, Z1 - 0.05, '#9ac0d8'); col1(0.9); break;
    case 'plant': box(X0 + 0.1, 0, Z0 + 0.1, X1 - 0.1, 0.5, Z1 - 0.1, '#8a5a3a'); pb.ball(cx, 0.95, cz, (X1 - X0) * 0.55, 0.55, (Z1 - Z0) * 0.55, '#4a8a3a', 1, 0.25); pb.ball(cx, 1.5, cz, (X1 - X0) * 0.38, 0.42, (Z1 - Z0) * 0.38, '#569a44', 1, 0.25); col1(1); break;
    case 'pooltable': box(X0, 0.74, Z0, X1, 0.86, Z1, '#5a3a24'); box(X0 + 0.15, 0.86, Z0 + 0.15, X1 - 0.15, 0.88, Z1 - 0.15, '#1e6a3a'); box(cx - 0.5, 0, cz - 0.4, cx + 0.5, 0.74, cz + 0.4, '#3a2a1e');
      for (let i = 0; i < 6; i++) box(X0 + 0.6 + i * 0.2, 0.88, cz - 0.06 + (i % 2) * 0.12, X0 + 0.72 + i * 0.2, 0.98, cz + 0.06 + (i % 2) * 0.12, ['#e8c030', '#2a6ab8', '#c81e1e', '#8a2a8a', '#ff8a2a', '#1a1a1a'][i]);
      box(X1 - 0.6, 0.88, cz - 0.06, X1 - 0.48, 0.98, cz + 0.06, '#f4f4f4'); col1(0.9); break;
    case 'bar': box(X0, 0, Z0, X1, 1.1, Z1, '#3a2418'); box(X0 - 0.05, 1.1, Z0 - 0.05, X1 + 0.05, 1.16, Z1 + 0.05, '#c8a040'); for (let i = 0; i < 6; i++) box(X0 + 0.2 + i * 0.4, 1.16, cz - 0.08, X0 + 0.3 + i * 0.4, 1.5, cz + 0.02, ['#3a8a4a', '#8a2a2a', '#c8a040', '#e8e8f0', '#3a3a8a', '#8a5a2a'][i % 6]); col1(1.16); break;
    case 'trophy': { const horiz = a1 - a0 > b1 - b0; box(X0, 1, Z0, X1, 3, Z1, '#2a1e14');
      // filled in from your progress when you walk in (see trophies)
      H.trophyWalls = (H.trophyWalls || []).concat([{ x0: X0, z0: Z0, x1: X1, z1: Z1, horiz }]); break; }
    case 'gym': box(X0 + 0.6, 0, cz - 0.3, X1 - 0.6, 0.5, cz + 0.3, '#2a2a30'); box(X0 + 0.6, 0.5, cz - 0.35, X1 - 1.2, 0.62, cz + 0.35, '#c81e1e'); box(X0, 0, Z0, X0 + 0.1, 1.6, Z0 + 0.1, '#8a8a90'); box(X0, 0, Z1 - 0.1, X0 + 0.1, 1.6, Z1, '#8a8a90');
      box(X0 - 0.3, 1.4, Z0 - 0.2, X0 + 0.4, 1.46, Z1 + 0.2, '#c8c8d0'); box(X0 - 0.3, 1.2, Z0 - 0.3, X0 + 0.4, 1.66, Z0 - 0.15, '#1a1a1e'); box(X0 - 0.3, 1.2, Z1 + 0.15, X0 + 0.4, 1.66, Z1 + 0.3, '#1a1a1e'); col1(0.6); break;
    case 'treadmill': box(X0, 0, Z0, X1, 0.2, Z1, '#2a2a30'); box(X0 + 0.1, 0.2, Z0 + 0.2, X1 - 0.1, 0.22, Z1 - 0.2, '#1a1a1e'); box(X0, 0, Z0, X1, 1.3, Z0 + 0.12, '#3a3a40'); box(X0, 1.2, Z0, X1, 1.3, Z0 + 0.5, '#4a4a54'); col1(0.3); break;
    case 'weights': box(X0, 0, Z0, X1, 0.9, Z1, '#3a3a40'); for (let i = 0; i < 4; i++) box(X0 + 0.15 + i * (X1 - X0 - 0.3) / 4, 0.9, Z0 + 0.1, X0 + 0.3 + i * (X1 - X0 - 0.3) / 4, 1.1, Z1 - 0.1, '#1a1a1e'); col1(1); break;
    case 'mirror': box(X0, 0.4, Z0, X1, 2.6, Z1, '#c8d8e8'); break;
    case 'pool': box(X0 - 0.4, 0, Z0 - 0.4, X1 + 0.4, 0.1, Z1 + 0.4, '#e8e8e0'); box(X0, 0.08, Z0, X1, 0.1, Z1, '#2a9ad8'); box(X0 + 0.4, 0.101, Z0 + 0.4, X1 - 0.4, 0.103, Z1 - 0.4, '#4ab8f0');
      // the water: you don't walk in, you GO FOR A SWIM from the edge (updateHome keeps you out / in)
      H.pools = (H.pools || []).concat([{ x0: X0, z0: Z0, x1: X1, z1: Z1 }]); break;
    case 'loungers': for (let z = Z0; z < Z1 - 0.5; z += 1.4) box(X0, 0.3, z, X1, 0.42, z + 1, '#f4f4f0'); break;
    case 'art': box(X0, 1.4, Z0, X1, 2.8, Z1, '#c8a040'); box(X0 + (alongX ? 0.12 : -0.02), 1.52, Z0 + (alongX ? -0.02 : 0.12), X1 - (alongX ? 0.12 : -0.02), 2.68, Z1 - (alongX ? -0.02 : 0.12), ['#2a4a8a', '#8a2a3a', '#3a6a3a'][Math.floor(Math.abs(a0)) % 3]); break;
    case 'shelf': box(X0, 0, Z0, X1, 2.4, Z1, '#5a3a24'); for (let y = 0.3; y < 2.3; y += 0.5) for (let z = Z0 + 0.1; z < Z1 - 0.2; z += 0.22) box(X0 - 0.05, y, z, X0 + 0.02, y + 0.36, z + 0.16, ['#8a2a2a', '#2a4a8a', '#c8a040', '#3a6a3a', '#e8e0d0'][Math.floor(z * 7) % 5]); col1(2.4); break;
    case 'skyline': {   // the city at night past the glass
      for (let i = 0; i < 26; i++) { const x = -60 + i * 4.6 + (i * 37 % 7), z = -34 - (i * 53 % 23), w = 3 + (i * 31 % 4), hh = 10 + (i * 71 % 40); box(ox + x, -20, oz + z, ox + x + w, hh, oz + z + w, '#0e1220');
        for (let y = -2; y < hh - 2; y += 2.4) for (let q = 0.4; q < w - 0.4; q += 1.1) if ((i + y + q * 3) % 3 < 1.4) box(ox + x + q, y, oz + z + w + 0.01, ox + x + q + 0.5, y + 1, oz + z + w + 0.03, '#ffd88a'); }
      break; }
    case 'loungerX': break;
  }
}

// ---------------------------------------------------------------- the trophy wall (built each time you walk in)
let trophyMesh = null, carMeshes = [];
function trophies(H) {
  if (trophyMesh) { R.scene.remove(trophyMesh); trophyMesh = null; }
  if (!H.trophyWalls) return;
  const s = G.save, pb = new MB(), list = [];
  const jobsDone = Object.values(s.jobs || {}).reduce((a, b) => a + b, 0), worth = s.cash + s.stash;
  for (const [n, c] of [[1, '#c87a3a'], [10, '#c8c8d0'], [25, '#e8c030'], [50, '#e8c030'], [100, '#7ae8ff']]) if (jobsDone >= n) list.push({ kind: 'plaque', col: c });
  for (const [n, c] of [[10000, '#3a8a4a'], [100000, '#3aa84a'], [1000000, '#e8c030'], [10000000, '#7ae8ff']]) if (worth >= n || (s.bestWorth || 0) >= n) list.push({ kind: 'cash', col: c });
  for (let i = 0; i < Math.min(6, s.paintings || 0); i++) list.push({ kind: 'art', col: ['#2a4a8a', '#8a2a3a', '#3a6a3a'][i % 3] });
  if ((s.jobs || {}).bank) list.push({ kind: 'plaque', col: '#e8e8f0' });
  let k = 0;
  for (const w of H.trophyWalls) {
    const len = w.horiz ? w.x1 - w.x0 : w.z1 - w.z0, cols = Math.floor(len / 0.9), n = cols * 2, lead = (len - cols * 0.9) / 2;
    for (let i = 0; i < n && k < list.length; i++, k++) {
      const it = list[k], u = lead + (Math.floor(i / 2) + 0.5) * 0.9, y = i % 2 ? 1.25 : 2.1, sz = it.kind === 'art' ? 0.36 : 0.3;
      // which way the board faces: into the room (room coords are centered on the home, so the side of 0 tells us)
      const p = w.horiz ? [w.x0 + u, (w.z0 + w.z1) / 2] : [(w.x0 + w.x1) / 2, w.z0 + u], face = w.horiz ? (w.z0 > 0 ? -1 : 1) : (w.x0 - H.ox > 0 ? -1 : 1);
      const d0 = 0.06 * face, d1 = 0.12 * face;
      if (w.horiz) { pb.box(p[0] - sz, y, p[1] + Math.min(d0, d1), p[0] + sz, y + sz * 1.6, p[1] + Math.max(d0, d1), it.kind === 'art' ? '#c8a040' : '#3a2a1e'); pb.box(p[0] - sz * 0.7, y + 0.1, p[1] + Math.min(d1, d1 + 0.02 * face), p[0] + sz * 0.7, y + sz * 1.4, p[1] + Math.max(d1, d1 + 0.02 * face), it.col); }
      else { pb.box(p[0] + Math.min(d0, d1), y, p[1] - sz, p[0] + Math.max(d0, d1), y + sz * 1.6, p[1] + sz, it.kind === 'art' ? '#c8a040' : '#3a2a1e'); pb.box(p[0] + Math.min(d1, d1 + 0.02 * face), y + 0.1, p[1] - sz * 0.7, p[0] + Math.max(d1, d1 + 0.02 * face), y + sz * 1.4, p[1] + sz * 0.7, it.col); }
    }
  }
  if (pb.p.length) { trophyMesh = new THREE.Mesh(pb.geo(), VC); R.scene.add(trophyMesh); }
}
// your stored cars, parked in the garage spots
function showCars(H, id) {
  for (const m of carMeshes) R.scene.remove(m.mesh); carMeshes = [];
  const g = (G.save.garages || {})[id] || [];
  g.forEach((rec, i) => { const s = H.slots[i]; if (!s) return; const m = makeCar(rec.type, rec.color); const root = m.root || m; root.position.set(H.ox + s.x, 0, s.z); root.rotation.y = s.a; R.scene.add(root); carMeshes.push({ mesh: root, rec, i, x: H.ox + s.x, z: s.z, a: s.a, C: CARS[rec.type] }); });
  H.shownKey = g.map(r => r.id).join(',');
}

// ---------------------------------------------------------------- walking in / out
export function enterHomeRoom(id, onIn) {
  const H = HOME3D[id], pl = G.player; if (!H) return;
  G.frozen = true; G.hud.fade = 1;
  setTimeout(() => {
    const fd = H.front;
    G.inside = { home: id, kind: 'home', rm: { name: HOMES[id].name, ox: H.ox, oz: 0 }, opt: {}, place: null, t: 0, H };
    pl.x = H.ox + fd[0]; pl.z = fd[1] - 1.6; pl.a = Math.PI; pl.y = 0; pl.knock = 0;
    G.camYaw = Math.PI; G.camPitch = 0.2;
    setInside(true, H.dim);
    trophies(H); showCars(H, id);
    G.frozen = false; G.hud.fade = 0;
    G.hud.area = HOMES[id].name; G.hud.areaT = 2.5;
    if (onIn) onIn();
  }, 380);
}
export function clearHomeRoom() {
  if (trophyMesh) { R.scene.remove(trophyMesh); trophyMesh = null; }
  for (const m of carMeshes) R.scene.remove(m.mesh); carMeshes = [];
  if (G.inside && G.inside.home) { G.inside = null; setInside(false); }
}

// ---------------------------------------------------------------- what you can do near things
// main.js fills G.homeAct with the handlers (stash, closet, laptop, board, shop, property, bed, garage, car, tv, pool, gym, swim, trophy)
const LABEL = { stash: 'OPEN THE SAFE (STASH)', closet: 'CLOSET (WARDROBE)', laptop: 'LAPTOP (ONLINE JOBS)', board: 'CORKBOARD (STREET JOBS)', shop: 'SUPPLIER (DRUGS + GUNS)', property: 'PAPERS (PROPERTY + MARKET)', bed: 'SLEEP (SAVE GAME)', garage: 'KEY BOX (GARAGE: BUY CARS)',
  tv: 'WATCH TV', pool: 'SHOOT POOL', gym: 'WORK OUT', swim: 'GO FOR A SWIM', trophy: 'LOOK AT YOUR TROPHIES' };
export function homeActions() {
  const I = G.inside, H = I.H, pl = G.player, out = [], A = G.homeAct || {};
  if (pl.car || pl.knock > 0) return out;
  if (I.swim) return [{ label: 'GET OUT OF THE POOL', pri: 7, fn: () => swimOut() }];
  if (G.hud.meter) return out;
  const near = (x, z, r) => dist2(pl.x, pl.z, x, z) < r * r;
  const fd = H.front;
  if (near(H.ox + fd[0], fd[1] - 0.6, 1.9)) out.push({ label: 'LEAVE', pri: 4, fn: () => A.leave && A.leave() });
  for (const [act, x, z, extra] of H.obj) {
    const r = act === 'swim' || act === 'trophy' ? 2.4 : 1.7, d = Math.sqrt(dist2(pl.x, pl.z, H.ox + x, z)); if (d > r) continue;
    const label = typeof extra === 'string' ? extra : LABEL[act];
    if (A[act]) out.push({ label, pri: 5 + (r - d) * 0.1, fn: () => A[act]({ x: H.ox + x, z, face: typeof extra === 'number' ? extra : null }) });
  }
  // your cars: walk up to the driver's side
  for (const c of carMeshes) if (near(c.x, c.z, 3)) { out.push({ label: 'DRIVE OUT THE ' + c.C.name, pri: 6, fn: () => A.car && A.car(c.i) }); break; }
  return out;
}
// ---------------------------------------------------------------- the pool (the water)
export function swimIn() {
  const I = G.inside, H = I.H, pl = G.player, P = (H.pools || [])[0]; if (!P) return;
  G.hud.fade = 0.6; Snd.sfx('splash');
  pl.x = Math.max(P.x0 + 0.6, Math.min(P.x1 - 0.6, pl.x)); pl.z = Math.max(P.z0 + 0.6, Math.min(P.z1 - 0.6, pl.z));
  I.swim = true; pl.weapon = 'fists';
  setTimeout(() => { G.hud.fade = 0; }, 250);
  toast('NICE AND COOL', '#4ab8f0');
}
function swimOut() {
  const I = G.inside, H = I.H, pl = G.player, P = H.pools[0];
  // climb out at the closest edge
  const d = [[pl.x - P.x0, 'w'], [P.x1 - pl.x, 'e'], [pl.z - P.z0, 'n'], [P.z1 - pl.z, 's']].sort((a, b) => a[0] - b[0])[0][1];
  if (d === 'w') pl.x = P.x0 - 0.9; if (d === 'e') pl.x = P.x1 + 0.9; if (d === 'n') pl.z = P.z0 - 0.9; if (d === 's') pl.z = P.z1 + 0.9;
  I.swim = false; pl.m.root.position.y = 0; Snd.sfx('splash', 0.5);
}
export function updateHome(dt) {
  const I = G.inside, H = I.H, pl = G.player;
  I.t += dt;
  // the water: in it you paddle around (sunk to the chest), out of it you can't walk in
  for (const P of H.pools || []) {
    const inX = pl.x > P.x0 - 0.3 && pl.x < P.x1 + 0.3 && pl.z > P.z0 - 0.3 && pl.z < P.z1 + 0.3;
    if (I.swim) { pl.x = Math.max(P.x0 + 0.5, Math.min(P.x1 - 0.5, pl.x)); pl.z = Math.max(P.z0 + 0.5, Math.min(P.z1 - 0.5, pl.z)); pl.m.root.position.set(pl.x, -0.95, pl.z); pl.m.gun.visible = false; }
    else if (inX) {
      const d = [[pl.x - (P.x0 - 0.3), 0], [(P.x1 + 0.3) - pl.x, 1], [pl.z - (P.z0 - 0.3), 2], [(P.z1 + 0.3) - pl.z, 3]].sort((a, b) => a[0] - b[0])[0][1];
      if (d === 0) pl.x = P.x0 - 0.3; else if (d === 1) pl.x = P.x1 + 0.3; else if (d === 2) pl.z = P.z0 - 0.3; else pl.z = P.z1 + 0.3;
    }
  }
  // cars in the garage are solid
  for (const c of carMeshes) {
    const [fx, fz] = fwd(c.a), o = c.C.len / 2 - c.C.wid / 2, rr = c.C.wid / 2 + 0.4;
    for (const s of [1, -1, 0]) { const cx = c.x + fx * o * s, cz = c.z + fz * o * s, d2 = dist2(pl.x, pl.z, cx, cz); if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), k = (rr - d) / d; pl.x += (pl.x - cx) * k; pl.z += (pl.z - cz) * k; } }
  }
  // the garage changed (bought / took out a car from the key box): park them again
  const key = ((G.save.garages || {})[I.home] || []).map(r => r.id).join(',');
  if (key !== H.shownKey) showCars(H, I.home);
  // walk out the front door
  const fd = H.front;
  if (I.t > 1.2 && !G.frozen && Math.abs(pl.x - (H.ox + fd[0])) < fd[2] / 2 && pl.z > fd[1] - 0.45 && G.homeAct && G.homeAct.leave) G.homeAct.leave();
  void pushOut; void fmt$; void Snd; void toast;
}
