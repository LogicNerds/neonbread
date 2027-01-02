// LA SIERRA FASHION CENTER, inside: the concourse (shoppers, mall cops, a food court) and the seven shops off it, each with
// its own door and a quick fade. Leaving a shop puts you back in the concourse (enterRoom's opt.sub).
// Jobs: THE TAIL, CLOSING TIME, BLACK FRIDAY, THE WEEKEND TAKE. Street opportunities: shoplifter, bags in a car (opps.js runs them).
import { THREE, R, MB, VS, signTex, tex } from './gfx.js';
import { frame, frameAt, PIECES, glow, shade, tube, lathe } from './furniture.js';
import { CITY, rayHit, addCol } from './city.js';
import { G, dist, dist2, rand, irand, pick, fmt$, angWrap, angTo } from './state.js';
import { NAMES, BUSINESSES, ROB_BIZ, isGun, mallOpen, mallCrowd } from './config.js';
import { Snd } from './audio.js';
import { addPerson, addCar, removeCar, removePerson, setHeat, heatLevel, toast, randomLook, hurtPlayer, dropCash, crime, scare, onHeatClear } from './world.js';
import { enterRoom, leaveRoom, ROOMS, ROB_PAY } from './interior.js';
import { bizEarned, pay } from './economy.js';
import { JOB_DEFS, MX, addMark, moveMark, dropMark, near, obj, own, getAway, hold, roomPed, payOf, pry } from './jobs.js';
import { inMark, fights } from './houses.js';

// ---------------------------------------------------------------- the rooms
const MO = [700, 900];
const hour = () => G.save && G.save.clock != null ? G.save.clock : 8;
// each shop: where its door is in the concourse, which way it faces, and its sign
const SHOP = {
  vape: { x: -17.5, z: -13, a: 0, w: 5.5, sign: 'BIG CLOUD VAPES', bg: '#2a1a4a', fg: '#8affc8', glow: '#9a7ae8' },
  electronics: { x: -9.6, z: -13, a: 0, w: 7.5, sign: 'VOLT HOUSE', bg: '#0a2a5a', fg: '#ffe04a', glow: '#7ab8ff' },
  theater: { x: 0, z: -13, a: 0, w: 9, sign: 'STARLINE CINEMAS', bg: '#5a0a14', fg: '#ffd88a', glow: '#ffb060' },
  clothes: { x: 9.6, z: -13, a: 0, w: 7.5, sign: 'THREADBARE', bg: '#e8e4da', fg: '#1a1a1a', glow: '#fff0d8' },
  pretzel: { x: 17.5, z: -13, a: 0, w: 5.5, sign: 'SALTY\'S PRETZELS', bg: '#7a3a12', fg: '#ffe8b0', glow: '#ffcf80' },
  deptstore: { x: -22, z: 0, a: Math.PI / 2, w: 11, sign: 'HARLOW\'S', bg: '#1a1a22', fg: '#f0e0c0', glow: '#ffeccc' },
  arcade: { x: 22, z: -2, a: -Math.PI / 2, w: 9, sign: 'NEON BREAD ARCADE', bg: '#1a0a2a', fg: '#ff5ad8', glow: '#c04aff' },
};
const CABS = [['CHONX \'26', '/chonx26/'], ['YEET THE BABY', '/yeet/'], ['BODY THE KAREN', '/karen/'], ['GRANDMA THEFT AUTOMATIC', '/gta/'], ['CHONX: CHEEKY OPS', '/cheekyops/'], ['CHONX FIVE O', '/fiveo/'], ['PED X-ING', '/pedxing/']];
// the arcade's sign: the real Neon Bread logo (from the main site), then ARCADE
function arcadeSign() {
  const W = 1080, H = 200, img = new Image(), draw = g => {
    const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#22103a'); q.addColorStop(1, '#0e0518'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    g.lineWidth = 7; g.strokeStyle = '#ff3ad8'; g.shadowColor = '#ff3ad8'; g.shadowBlur = 16; g.strokeRect(10, 10, W - 20, H - 20); g.shadowBlur = 0;
    if (img.naturalWidth) g.drawImage(img, 120, 16, 168 * 300 / 198, 168);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = '900 132px Arial, sans-serif'; g.shadowColor = '#3ad8ff'; g.shadowBlur = 26; g.fillStyle = '#e8fbff'; for (let i = 0; i < 2; i++) g.fillText('ARCADE', 425, H / 2 + 6, 540); g.shadowBlur = 0;
  };
  const t = tex(W, H, draw, false); img.onload = () => { draw(t.image.getContext('2d')); t.needsUpdate = true; }; img.src = '/neon-bread-logos/neonbread-logo-nav.png';
  return t;
}
const CAB_AT = [[-9.9, -6.9], [-7.7, -6.9], [-5.5, -6.9], [-3.3, -6.9], [-1.1, -6.9], [1.1, -6.9], [-10.9, -2.6]];
// what's on show in a shop window: (u, k) = where, and the how-manyth
function window1(F, id, u, k) {
  const c = pick(['#d83a4a', '#3a6ac8', '#e8c030', '#2a9a6a', '#f0f0f0', '#8a4ac8']), y = 0.48, v = 0.2;
  if (id === 'clothes' || id === 'deptstore') {   // a mannequin
    F.tube(u, y, v, u, y + 0.04, v, 0.09, '#c8ced6', 12); F.tube(u, y, v, u, y + 0.5, v, 0.014, '#c8ced6', 5); F.r(u - 0.1, y + 0.42, v - 0.06, u + 0.1, y + 0.9, v + 0.06, shade(c, 0.6), 0.05); F.r(u - 0.16, y + 0.86, v - 0.08, u + 0.16, y + 1.42, v + 0.08, c, 0.07); for (const s of [-1, 1]) F.r(u + s * 0.2 - 0.045, y + 0.9, v - 0.05, u + s * 0.2 + 0.045, y + 1.38, v + 0.05, c, 0.04); F.tube(u, y + 1.4, v, u, y + 1.5, v, 0.035, '#f0e6d8', 7); F.ball(u, y + 1.62, v, 0.1, 0.13, 0.09, '#f0e6d8', 1);
  } else if (id === 'electronics') { const f = frameAt(F, u, v, 0.74, 0.16); F.r(u - 0.3, y, v - 0.08, u + 0.3, y + 0.5, v + 0.08, '#f4f6fa', 0.03); PIECES.tvOn(f, { y: y + 0.5, on: true }); }
  else if (id === 'pretzel') { for (const q of [0, 0.5, 1]) { F.r(u - 0.32, y + q, v - 0.08, u + 0.32, y + q + 0.04, v + 0.08, '#8a5a34', 0.01); for (const s of [-0.18, 0.04, 0.24]) for (const [a, e] of [[-0.04, 0.09], [0.04, 0.09], [0, 0.17]]) F.ball(u + s + a, y + q + e, v, 0.05, 0.045, 0.035, '#c8843a', 1); } }
  else { F.r(u - 0.24, y, v - 0.08, u + 0.24, y + 0.3 + (k % 2) * 0.35, v + 0.08, '#f4f0e8', 0.03); const t = y + 0.3 + (k % 2) * 0.35; F.r(u - 0.16, t, v - 0.06, u + 0.16, t + 0.5, v + 0.06, c, 0.04); F.pane(u - 0.1, t + 0.14, u + 0.1, t + 0.36, v + 0.063, '#ffffff'); }
}
Object.assign(ROOMS, {
  mall: {
    ox: MO[0], oz: MO[1], w: 44, d: 26, h: 7, cam: 4.6, get crowd() { return mallCrowd(hour())[0]; }, mall: true, name: 'FASHION CENTER', wall: '#ece2d0', trim: '#b88a5a', floor: '#f4ece0', back: 'bare', inner: [], noRob: true, noRegister: true, noCounter: true,
    clerk: [0, 0], counter: [0, 0, 0, 0], register: [99, 99], shelves: [], loot: [],
    fixtures: [[-11, -1, -8.6, 1, 'kiosk'], [8, -4.6, 10.4, -2.6, 'kiosk'], [-6.5, 6.4, -4, 7.2, 'bench'], [4, -7.4, 6.5, -6.6, 'bench'], [-6.5, -7.4, -4, -6.6, 'bench'], [-3.6, 9.4, -2.4, 10.6, 'planter'], [2.4, 9.4, 3.6, 10.6, 'planter'], [-15.6, -6.6, -14.4, -5.4, 'planter'], [14.2, -8, 15.4, -6.8, 'planter'],
      [9.2, 3.4, 11, 5, 'table'], [13.2, 3.4, 15, 5, 'table'], [17.2, 3.4, 19, 5, 'table'], [9.2, 7.6, 11, 9.2, 'table'], [13.2, 7.6, 15, 9.2, 'table'], [17.2, 6.8, 19, 8.4, 'table'], [5.4, 12.34, 6.3, 12.98, 'atm'], [-20.6, 10, -16.4, 10.9, 'kitchen2'], [-21.6, 5.4, -20, 7.4, 'booth']],
    walk: [[-17, -10], [-10, -10.6], [-3, -10.4], [4, -10], [10, -10.6], [17, -10], [-19, 0], [-13, 4], [-6, 3.6], [0, 5], [6, 2.4], [12, 0.6], [19, -2], [12.2, 6.3], [16.1, 6.3], [-2, 8], [-12, 8.6], [-14, -2]],
    guardSpots: [[-13, 7], [15, 0.6], [0, -9]], guardRoute: [[-13, 7.5], [-13, -9], [0, -9.6], [13, -9.6], [12, 1], [3, 7]],
    office: [-18.5, 8.9], booth: [-19.2, 6.4],
    build(pb, ox, oz) {
      // the fountain in the middle
      lathe(pb, ox, oz, [[2.6, 0], [2.6, 0.5], [2.66, 0.52], [2.66, 0.6], [2.3, 0.6], [2.3, 0.4]], '#e6dac4', 28); lathe(pb, ox, oz, [[2.3, 0.5], [0.02, 0.51]], '#5abfe4', 28); lathe(pb, ox, oz, [[0.34, 0.4], [0.26, 1.1], [1.1, 1.32], [1.14, 1.42], [1.0, 1.42], [0.9, 1.34]], '#e6dac4', 20); lathe(pb, ox, oz, [[1.0, 1.38], [0.02, 1.39]], '#7ad4f2', 20); lathe(pb, ox, oz, [[0.16, 1.34], [0.12, 1.85], [0.5, 1.98], [0.52, 2.05], [0.02, 2.06]], '#e6dac4', 16);
      for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, c = Math.cos(a), q = Math.sin(a); tube(pb, [ox + c * 0.5, 2.02, oz + q * 0.5], [ox + c * 0.72, 1.42, oz + q * 0.72], 0.018, '#dff6ff', 4, 0.03); tube(pb, [ox + c * 1.1, 1.4, oz + q * 1.1], [ox + c * 1.42, 0.52, oz + q * 1.42], 0.025, '#dff6ff', 4, 0.045); }
      addCol(ox - 2.6, oz - 1.9, ox + 2.6, oz + 1.9, 1.3); addCol(ox - 1.9, oz - 2.6, ox + 1.9, oz + 2.6, 1.3);
      // storefronts: a lit window each side of a doorway, and a sign over it
      for (const id in SHOP) {
        const S = SHOP[id], along = S.a === 0, n = S.x < 0 || along ? 1 : -1, X = ox + S.x, Z = oz + S.z, w = S.w / 2;
        const bx = (a0, y0, a1, y1, t, col) => along ? pb.box(X + a0, y0, Z, X + a1, y1, Z + t, col) : pb.box(Math.min(X, X + n * t), y0, Z + a0, Math.max(X, X + n * t), y1, Z + a1, col);
        const F = along ? frame(pb, X - w, Z, X + w, Z + 0.3, 's') : frame(pb, n > 0 ? X : X - 0.3, Z - w, n > 0 ? X + 0.3 : X, Z + w, n > 0 ? 'e' : 'w'), m0 = F.W / 2; void bx;
        F.r(0, 0, 0, F.W, 4.9, 0.1, '#4a423c', 0.03); F.r(0, 3.2, 0.06, F.W, 3.34, 0.2, '#d8c8a8', 0.02); for (const u of [0, F.W - 0.22]) F.r(u, 0, 0.05, u + 0.22, 4.9, 0.2, '#e8dcc4', 0.03);
        for (const [a, e] of [[0.32, m0 - 1.1], [m0 + 1.1, F.W - 0.32]]) { if (e - a < 0.4) continue; F.r(a - 0.06, 0.3, 0.08, e + 0.06, 3.14, 0.13, '#d8dce2', 0.015); F.pane(a, 0.5, e, 3.08, 0.133, glow(S.glow, 1.25)); F.r(a - 0.06, 0.06, 0.08, e + 0.06, 0.48, 0.28, '#5e5248', 0.02);
          for (let k = 0, c = Math.max(1, Math.floor((e - a) / 0.85)); k < c; k++) window1(F, id, a + (e - a) * (k + 0.5) / c, k); }
        F.r(m0 - 0.96, 0, 0.06, m0 + 0.96, 3.12, 0.13, '#d8dce2', 0.02); F.pane(m0 - 0.86, 0.02, m0 + 0.86, 2.5, 0.133, glow('#e8d8b0', 0.9)); F.pane(m0 - 0.86, 2.6, m0 + 0.86, 3.04, 0.133, glow(S.glow, 1.1)); F.x(m0 - 0.03, 0.02, 0.13, m0 + 0.03, 2.5, 0.15, '#d8dce2'); for (const q of [-0.12, 0.12]) F.tube(m0 + q, 0.9, 0.18, m0 + q, 1.5, 0.18, 0.018, '#8a9098', 6);
        const sw = Math.min(S.w - 0.4, 7), m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 5.4), new THREE.MeshBasicMaterial({ map: id === 'arcade' ? arcadeSign() : signTex(S.sign, S.bg, S.fg, 5.4) }));
        m.position.set(along ? X : X + n * 0.19, 4.1, along ? Z + 0.19 : Z); m.rotation.y = S.a; R.scene.add(m); F.r(m0 - sw / 2 - 0.06, 4.1 - sw / 10.8 - 0.06, 0.06, m0 + sw / 2 + 0.06, 4.1 + sw / 10.8 + 0.06, 0.18, S.bg, 0.02);
      }
      // skylights: daylight by day, dark after closing (openRoom sets the color)
      this.sky = new THREE.MeshBasicMaterial({ color: 0xd6ebfa }); const sb = new MB(); for (const x of [-15, -5, 5, 15]) sb.box(ox + x - 3.6, 6.9, oz - 9, ox + x + 3.6, 6.96, oz + 9, '#ffffff', 0, 'b'); R.scene.add(new THREE.Mesh(sb.geo(), this.sky));
      for (const x of [-15, -5, 5, 15]) for (const z of [-4.5, 0, 4.5]) pb.box(ox + x - 3.6, 6.8, oz + z - 0.06, ox + x + 3.6, 6.9, oz + z + 0.06, '#b8b0a0');
      const s2 = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshBasicMaterial({ map: signTex('MALL OFFICE', '#1a1a1e', '#ffffff', 5.3) })); s2.position.set(ox - 18.5, 2.9, oz + 12.9); s2.rotation.y = Math.PI; R.scene.add(s2);
      { const F = frame(pb, ox - 19.2, oz + 12.88, ox - 17.8, oz + 13, 'n'); F.r(-0.1, 0, 0, F.W + 0.1, 2.5, 0.08, '#e8dcc4', 0.02); F.r(0, 0, 0.02, F.W, 2.4, 0.11, '#7a5234', 0.02); for (const [a, e] of [[0.2, 1], [1.2, 2.2]]) F.r(0.2, a, 0.08, F.W - 0.2, e, 0.125, '#8c6242', 0.015); F.ball(F.W - 0.12, 1.1, 0.15, 0.045, 0.045, 0.045, '#e8c860', 1); }
      pb.box(ox + 8.4, 0.004, oz + 2.4, ox + 20.4, 0.012, oz + 10.4, '#d8b88a');   // food court floor
    },
  },
  pretzel: {
    ox: MO[0] + 100, oz: MO[1], w: 12, d: 10, name: 'PRETZEL STAND', wall: '#f0d8b0', floor: '#d8a868', shirt: '#7a3a12', hat: 'cap', inner: [], back: 'shelf', backCols: ['#a8622a', '#c8843a', '#8a4a1e', '#e8d0a0'],
    clerk: [0, -3.8], counter: [-3, -3.2, 3, -2.4], register: [1, -2.4], shelves: [], safe: [4.8, -4.2],
    fixtures: [[-4.8, 0, -3.2, 1.4, 'table'], [1.6, 0.4, 3.2, 1.8, 'table'], [-5.9, -3, -5.2, -1.4, 'vending']],
    loot: [[-1.4, -1.8, 'GRAB THE TIP JAR'], [-4, 2.2, 'GRAB A WALLET OFF A TABLE']], walk: [[-2, -1.2], [2.4, -1.2], [-2, 2.6], [0, 3.4], [4.4, 2.6]], guardSpots: [[4, 3]],
  },
  vape: {
    ox: MO[0] + 200, oz: MO[1], w: 12, d: 10, name: 'VAPE SHOP', wall: '#4a3a6a', trim: '#8affc8', floor: '#8a7aa8', shirt: '#1a1a1e', inner: [], back: 'shelf', backCols: ['#ff5ac8', '#5affc8', '#ffe04a', '#5a9aff', '#e8e8f0'],
    clerk: [0, -3.8], counter: [-3, -3.2, 3, -2.4], register: [-1, -2.4], shelves: [[-5.9, -2, -5.3, 3], [5.3, -2, 5.9, 3]], safe: [4.8, -4.2],
    fixtures: [[-1.5, 0.3, 1.5, 1.1, 'case']],
    loot: [[-4.5, 0.8, 'GRAB VAPES OFF THE WALL'], [4.5, 0.8, 'GRAB VAPES OFF THE WALL'], [1.5, -1.8, 'GRAB THE TIP JAR']], walk: [[-3, -1.4], [3, -1.4], [-3, 2.6], [3, 2.6], [0, 3.4]], guardSpots: [[4, 3]],
  },
  clothes: {
    ox: MO[0] + 300, oz: MO[1], w: 18, d: 12, name: 'CLOTHING STORE', wall: '#f0ece4', floor: '#c8a884', shirt: '#2a2a2e', inner: [], back: 'shelf', backCols: ['#2a4a7a', '#8a2a3a', '#e8e4da', '#3a5a3a', '#1a1a1e', '#c8a070'],
    clerk: [-5, -4.8], counter: [-7.5, -4.2, -2.5, -3.4], register: [-5, -3.4], shelves: [[8.3, -4, 8.9, 2.5]], safe: [7.6, -5.2],
    fixtures: [[-6, -0.6, -3, 0.4, 'rack'], [-6, 2, -3, 3, 'rack'], [2.4, -2.6, 5.4, -1.6, 'rack'], [2.4, 0, 5.4, 1, 'rack'], [-1, -0.8, 1, 0.6, 'table'], [0.6, -5.95, 2.8, -5.9, 'mirror'], [3.4, -5.95, 5.6, -5.9, 'mirror']],
    loot: [[-4.5, 1.2, 'STUFF A JACKET IN YOUR SHIRT'], [3.9, -0.8, 'GRAB SOME JEANS'], [7.4, -0.6, 'GRAB A STACK OF SHIRTS']], walk: [[-2, -2.2], [1.6, -2.4], [6.6, 2], [-2, 1.4], [0, 3.6], [3.5, 2.4], [-7.4, 1]], guardSpots: [[6, 4.4]],
  },
  electronics: {
    ox: MO[0] + 400, oz: MO[1], w: 18, d: 13, name: 'ELECTRONICS STORE', wall: '#d8e0ec', trim: '#0a2a5a', floor: '#9aa4b4', shirt: '#0a2a5a', inner: [], back: 'shelf', backCols: ['#1a1a1e', '#3a7ad8', '#e8e8f0', '#ffe04a'],
    clerk: [-4, -5.3], counter: [-7, -4.7, -1, -3.9], register: [-4, -3.9], shelves: [[-8.9, -2, -8.3, 4.5]], safe: [7.6, -5.7],
    fixtures: [[1.2, -6.45, 3.6, -6.4, 'tv'], [4, -6.45, 6.4, -6.4, 'tv'], [8.9, -3.6, 8.95, -1.2, 'tv'], [8.9, -0.6, 8.95, 1.8, 'tv'], [8.9, 2.2, 8.95, 4.2, 'tv'], [-5, -0.8, -2.4, 0.2, 'case'], [-5, 2, -2.4, 3, 'case'], [1.6, -1.4, 4.6, -0.2, 'table'], [1.6, 1.4, 4.6, 2.6, 'table']],
    loot: [[-3.7, 1.1, 'SMASH A CASE, GRAB PHONES'], [3.1, 0.6, 'GRAB A LAPTOP OFF THE TABLE'], [-7.4, 1, 'GRAB HEADPHONES OFF THE SHELF']], walk: [[-1, -2.4], [6, -3.4], [7, 1], [0, 0.6], [0, 4], [-6.6, 1], [3, 3.8]], guardSpots: [[6.6, 4.4]],
  },
  deptstore: {
    ox: MO[0] + 500, oz: MO[1], w: 26, d: 18, h: 4.6, name: 'DEPARTMENT STORE', wall: '#ece6dc', floor: '#d4c8b4', shirt: '#1a1a22', inner: [], back: 'shelf', backCols: ['#c8a0c8', '#e8e0d0', '#a0b8d8', '#d8c080'],
    clerk: [8, -7.8], counter: [5, -7.2, 11, -6.4], register: [8, -6.4], shelves: [], safe: [1.6, -8.2],
    fixtures: [[3, -3.4, 6, -2.4, 'rack'], [8, -3.4, 11, -2.4, 'rack'], [3, 0, 6, 1, 'rack'], [8, 0, 11, 1, 'rack'], [3, 3.6, 6, 4.4, 'case'], [-3, 5, 0, 5.8, 'case'],
      [-10.8, -4.6, -8.8, -3.4, 'table'], [-6.6, -4.6, -4.6, -3.4, 'table'], [-10.8, -0.6, -8.8, 0.6, 'table'], [-6.6, -0.6, -4.6, 0.6, 'table'], [-10.8, 3.4, -8.8, 4.6, 'table'], [-6.6, 3.4, -4.6, 4.6, 'table'], [-2.2, -2, -0.9, -0.7, 'planter'], [-12.9, 5.8, -12.85, 8, 'mirror']],
    loot: [[4.5, 5.2, 'GRAB PERFUME OUT OF THE CASE'], [4.5, -1.6, 'GRAB A COAT'], [9.5, 1.8, 'GRAB A HANDBAG'], [-1.5, 6.6, 'GRAB THE JEWELRY']], walk: [[1, -5], [1, 2], [7, -1], [7, 2.6], [-2, 2], [-7.7, 2], [-7.7, -2.2], [0, 7.4], [11.8, 3], [-3, -5.6]], guardSpots: [[2, 6.6]], guardRoute: [[1, -5.6], [7, -1.2], [1, 2.6], [-7.7, 2], [-7.7, -2.2]],
    dock: [-7.7, -8], tvs: [[-5.6, 0], [-9.8, 4], [-5.6, 4], [11.9, -4.6, 0], [7, -1, 0], [7, 2.2, 0], [1.4, 6, 0], [11.9, 2.6, 0]],   // the first three are on tables, the rest on the floor across the store
    build(pb, ox, oz) { pb.box(ox - 8.9, 0, oz - 9, ox - 6.5, 2.6, oz - 8.94, '#5a5e66'); pb.box(ox - 8.7, 0.1, oz - 8.94, ox - 7.74, 2.5, oz - 8.91, '#7a7e86'); pb.box(ox - 7.66, 0.1, oz - 8.94, ox - 6.7, 2.5, oz - 8.91, '#7a7e86'); pb.box(ox - 8.2, 2.75, oz - 9, ox - 7.2, 3.05, oz - 8.94, '#2a8a3a'); },
  },
  arcade: {
    ox: MO[0] + 600, oz: MO[1], w: 22, d: 14, name: 'THE ARCADE', wall: '#2a1a44', trim: '#ff3ad8', floor: '#4a3a6a', shirt: '#ff3ad8', inner: [], dark: true, back: 'shelf', backCols: ['#ff5ac8', '#5ad8ff', '#ffe04a', '#8aff6a'],
    clerk: [7, -5.8], counter: [4.5, -5.2, 9.5, -4.4], register: [7, -4.4], shelves: [], safe: [3, -6.2],
    fixtures: CAB_AT.slice(0, 6).map(([x, z]) => [x - 0.55, z, x + 0.55, z + 1, 'cabinet']).concat([[-10.9, -3.15, -9.9, -2.05, 'cabinet'], [-10.9, 0, -9.9, 1.1, 'cabinet'], [-10.9, 2, -9.9, 3.1, 'cabinet'], [-4, -0.6, -1, 1, 'felt2'], [1, -0.6, 4, 1, 'felt2'], [9.9, -1.6, 10.9, -0.4, 'vending'], [9.9, 0.2, 10.9, 1.4, 'vending']]),
    loot: [[9.2, 0.8, 'BREAK INTO THE VENDING MACHINE'], [-9.2, 1, 'BREAK OPEN A COIN BOX'], [4, -3.6, 'GRAB A GIANT TEDDY BEAR']], walk: [[-8, -4.6], [-3, -4.4], [1.6, -3.4], [6, -2.6], [-8, 2], [0, 2.8], [5.6, 2.6], [0, 5]], guardSpots: [[8, 4.6]],
  },
  theater: {
    ox: MO[0] + 700, oz: MO[1], w: 22, d: 14, h: 4.6, name: 'THE MOVIE THEATER', wall: '#6a1a24', trim: '#d8a84a', floor: '#8a2a34', shirt: '#5a0a14', inner: [], back: 'shelf', backCols: ['#f0d080', '#c81e1e', '#ffffff', '#3a2a1a'],
    clerk: [0, -5.8], counter: [-5, -5.2, 5, -4.4], register: [-2, -4.4], shelves: [], safe: [8.6, -6.2],
    fixtures: [[-10.95, -4, -10.9, -2, 'art'], [-10.95, -1, -10.9, 1, 'art'], [-10.95, 2, -10.9, 4, 'art'], [10.9, -3, 10.95, -1, 'art'], [10.9, 0, 10.95, 2, 'art'], [-8, 1.4, -5, 2.3, 'couch'], [5, 1.4, 8, 2.3, 'couch'], [-9.9, -6.8, -8.7, -5.8, 'vending'], [-1.2, 0.6, 1.2, 1.6, 'case']],
    loot: [[3.4, -3.8, 'GRAB THE TIP JAR'], [-9.2, -5, 'BREAK INTO THE VENDING MACHINE'], [0, 2.3, 'GRAB A STACK OF GIFT CARDS']], walk: [[-4, -2.6], [3, -2.6], [-7, -1], [7, -1], [0, 3.6], [-4, 4.6], [4, 4.6]], guardSpots: [[7.6, 4.6]],
  },
});
Object.assign(ROB_PAY, { pretzel: [300, 600], arcade: [900, 1800], theater: [2500, 5000] });
// the shops as places you go in and out of: their spot in the concourse; out = where that is in the city
const PL = {};
export const shopPlace = id => PL[id] || (PL[id] = { x: MO[0] + SHOP[id].x + Math.sin(SHOP[id].a) * 1.2, z: MO[1] + SHOP[id].z + Math.cos(SHOP[id].a) * 1.2, a: SHOP[id].a, name: id, get out() { return CITY.places.mall; } });
const inMall = () => !!(G.inside && G.inside.kind === 'mall');
const L = (rm, q) => [rm.ox + q[0], rm.oz + q[1]];

// ---------------------------------------------------------------- coming in, and the shop doors
export function enterMall(opt) { enterRoom('mall', CITY.places.mall, Object.assign({ bizId: 'mall', guards: 3, mallCops: true }, opt || {})); }
// a mall job while it's closed: the clock jumps to when it opens (Closing Time: to the evening, so there's a closing to wait for)
function waitForOpen(h = 10) { if (mallOpen(hour())) return; G.save.clock = h; toast('YOU WAIT FOR THE MALL TO OPEN. ' + (h > 12 ? h - 12 + ':00 PM' : h + ':00 AM'), '#9aaad8'); }
// the concourse through the day: people come and go, and at 10 PM everybody goes home, you included
export function mallTick(dt) {
  const I = G.inside; if (I.opt.closed || I.panic) return;
  const shoppers = G.peds.filter(p => p.room && p.kind === 'customer' && !p.dead && !p.goingHome);
  const leave = p => { p.goingHome = true; p.brain = (p, dt, A) => { if (I.panic) { p.brain = null; return; } if (p.z > I.rm.oz + I.rm.d / 2 - 1) { removePerson(p); return; } A.walk(I.rm.ox, I.rm.oz + I.rm.d / 2 + 0.6, 1.7); }; };
  if (I.opt.crowd != null) return;   // jobs keep their own crowd and don't get cut off by closing time
  const open = mallOpen(hour());
  I.crowdT = (I.crowdT || 3) - dt; if (I.crowdT <= 0) { I.crowdT = open ? 3 : 0.5; const want = I.rm.crowd; if (shoppers.length > want) leave(shoppers[0]); else if (shoppers.length < want) { const q = pick(I.rm.walk), p = roomPed('customer', I.rm.ox + rand(-0.6, 0.6), I.rm.oz + I.rm.d / 2 - 1.3, randomLook(), { state: 'browse', cash: irand(15, 90) }); p.wp = q; p.pers = Math.random() < 0.5 ? 'runner' : 'cower'; } }
  if (open) { if (hour() > 21.7 && !I.warned) { I.warned = true; toast('"THE FASHION CENTER IS CLOSING SOON"', '#ffd23a'); } return; }
  if (!I.shutT) { I.shutT = 25; toast('"WE\'RE CLOSED, FOLKS. HEAD FOR THE DOORS"', '#ffd23a'); }
  if (heatLevel() || G.frozen) return;
  I.shutT -= dt; if (I.shutT <= 0) { I.shutT = 999; toast('SECURITY WALKED YOU OUT', '#ffd23a'); leaveRoom(); }
}
function goShop(id) {
  const B = BUSINESSES[id], P = shopPlace(id);
  enterRoom(id, P, { sub: true, guards: (B || ROB_BIZ[id]).guards || 0, bizId: B ? id : null, onRobbed: () => { P.cool = G.t + 300; if (!G.mission) onHeatClear(() => { if (!G.mission && G.autosave) G.autosave('ROBBERY DONE'); }); } });
}
// what you can do in the concourse, and the cabinets in the arcade
export function mallActions() {
  const I = G.inside, pl = G.player, out = [], rm = I.rm;
  if (I.kind === 'arcade') {
    CAB_AT.forEach(([x, z], i) => { const side = i === 6, p = I.rm.props.find(q => q.kind === 'cabinet' && Math.abs(q.cx - rm.ox - (side ? x + 0.5 : x)) < 0.3 && Math.abs(q.cz - rm.oz - (side ? z : z + 0.5)) < 0.3); if (!p || p.dead || I.panic || I.rob) return;
      if (dist(pl.x, pl.z, rm.ox + (side ? x + 1.7 : x), rm.oz + (side ? z : z + 1.7)) < 1.1) out.push({ label: 'PLAY ' + CABS[i][0] + (G.save.biz.arcade ? '' : ' ($1)'), pri: 5, fn: () => { if (!G.save.biz.arcade && !pay(1)) { toast('YOU NEED A DOLLAR', '#ff6a6a'); Snd.sfx('deny'); return; } if (G.onArcade) G.onArcade(CABS[i][1]); } }); });
  }
  const own1 = I.opt.bizId && BUSINESSES[I.opt.bizId] && BUSINESSES[I.opt.bizId].mall && G.save.biz[I.opt.bizId];
  if (own1) {   // the shops (and the mall) pay you inside, not out on the street
    const id = I.opt.bizId, [x, z] = id === 'mall' ? L(rm, rm.office) : L(rm, [rm.register[0], rm.register[1] + 0.9]), due = bizEarned(id);
    if (dist(pl.x, pl.z, x, z) < 2.4) { if (own1.raidUntil > Date.now()) out.push({ label: BUSINESSES[id].name + ': CLOSED AFTER A RAID', pri: 4, fn: () => Snd.sfx('deny') }); else if (due > 0) out.push({ label: 'COLLECT FROM YOUR ' + BUSINESSES[id].name + ' (' + fmt$(due) + ')', pri: 6, fn: () => G.onCollect && G.onCollect(id) }); }
  }
  if (I.kind !== 'mall' || I.opt.noShops) return out;
  const open = mallOpen(hour());
  for (const id in SHOP) {
    const P = shopPlace(id); if (dist2(pl.x, pl.z, P.x, P.z) > 3.2) continue;
    const B = BUSINESSES[id], mine = B && G.save.biz[id];
    if (!open) out.push({ label: 'CLOSED FOR THE NIGHT', pri: 3, fn: () => Snd.sfx('deny') });
    else if (P.cool > G.t) out.push({ label: 'CLOSED. COME BACK LATER', pri: 3, fn: () => Snd.sfx('deny') });
    else out.push({ label: 'GO IN ' + (mine ? 'YOUR ' : 'THE ') + (B || ROB_BIZ[id]).name + (B && !mine ? ' (FOR SALE ' + fmt$(B.price) + ')' : ''), pri: 5, fn: () => goShop(id) });
  }
  return out;
}

// ---------------------------------------------------------------- mall cops: no guns. They yell, they run, they tackle
export function mallCop(g, route) {
  g.weapon = null; g.unarmed = true; g.m.gun.visible = false; g.hp = g.hpMax = 55; if (route) g.ri = irand(0, route.length - 1);
  if (heatLevel() >= 1) g.hostile = true;
  g.brain = (p, dt, A) => {
    const I = G.inside, pl = G.player;
    if (!p.hostile) {
      if (I.panic && (A.d < 24)) { p.hostile = true; if (!I.cops1) { I.cops1 = true; toast(pick(['"HEY! MALL SECURITY!"', '"SIR! SIR! STOP RIGHT THERE!"', '"THIS IS A FAMILY MALL!"']), '#ffd23a'); } return; }
      if (p.lureT > 0) { p.lureT -= dt; if (dist2(p.x, p.z, p.lureTo[0], p.lureTo[1]) > 1) A.walk(p.lureTo[0], p.lureTo[1], 1.8); return; }
      if (!route) return;
      const [x, z] = [I.rm.ox + route[p.ri][0], I.rm.oz + route[p.ri][1]]; if (dist2(p.x, p.z, x, z) < 1) p.ri = (p.ri + 1) % route.length; else A.walk(x, z, 1.3);
      return;
    }
    I.radio = (I.radio || 0) + dt / 3; if (I.radio > 5 && !I.radioed) { I.radioed = true; if (heatLevel() < 1) setHeat(1); toast('MALL SECURITY CALLED THE REAL COPS', '#ff6a6a'); }
    if (A.d > 1.3) A.walk(pl.x, pl.z, 5.1); else { A.face(); p.hitT = (p.hitT == null ? 0.4 : p.hitT) - dt; if (p.hitT <= 0 && !pl.dead) { p.hitT = 1.2; p.punch = 1; Snd.sfx('punch'); hurtPlayer(5, p); } }
  };
}

// helpers for the jobs
const clearLot = (x, z, r) => { for (const c of G.cars.slice()) if (c.lot && dist2(c.x, c.z, x, z) < r * r) removeCar(c); };
const mallDoor = () => CITY.places.mall;
const atDoor = () => !G.inside && !G.player.car && near(mallDoor().x, mallDoor().z, 3.4);
const SEC = () => ({ gender: 'm', skin: pick(['#f1c9a5', '#c68a5e', '#7a4a2a', '#e0ac82']), hair: 'short', hairCol: '#1a1410', shirt: '#5a6a5a', pants: '#2a302a', hat: 'cap', capCol: '#3a443a' });
function bagOn(p, col) { const b = new MB(); b.round(-0.2, -0.97, -0.1, 0.2, -0.68, 0.12, 0.05, col || '#2a5a3a'); for (const z of [-0.05, 0.07]) { tube(b, [-0.12, -0.7, z], [-0.05, -0.61, 0.01], 0.012, '#1a1a1e', 5); tube(b, [0.12, -0.7, z], [0.05, -0.61, 0.01], 0.012, '#1a1a1e', 5); } const m = new THREE.Mesh(b.geo(), VS); p.m.holdL.add(m); return m; }

// ---------------------------------------------------------------- THE TAIL (small)
// Somebody's carrying a bag that isn't his. Follow him through the crowd without getting made, then take it off him in the lot.
// He stops and looks around. Hang back, keep something between you, or stand with other shoppers.
const HATS = [['RED CAP', { hat: 'cap', capCol: '#c81e1e' }], ['WHITE CAP', { hat: 'cap', capCol: '#f0f0f0' }], ['GREEN BEANIE', { hat: 'beanie', capCol: '#2a7a3a' }]];
const TOPS = [['BLACK HOODIE', { top: 'hoodie', shirt: '#1a1a1e' }], ['BLUE HOODIE', { top: 'hoodie', shirt: '#2a5ac8' }], ['YELLOW HOODIE', { top: 'hoodie', shirt: '#e8b820' }]];
const tail = {
  id: 'tail', giver: 'boss',
  brief: () => [['boss', pick(['A man\'s walking around my mall with my money in a bag. He doesn\'t know we know. Keep it that way till he\'s outside.', 'Follow him. Don\'t talk to him, don\'t bump into him. When he gets to the parking lot, get the bag.'])]],
  start(M) { waitForOpen(); M.mark = addMark(mallDoor().x, mallDoor().z); M.stage = 0; M.h = pick(HATS); M.tp = pick(TOPS); M.look = Object.assign(randomLook(), M.h[1], M.tp[1]); M.pay = payOf(1400); M.sus = 0; M.far = 0; },
  actions(M) {
    if (M.stage === 0 && atDoor()) return [{ label: 'GO INSIDE THE MALL', pri: 6, fn: () => { waitForOpen(); dropMark(M.mark); M.mark = null; enterMall({ noShops: true, crowd: 13, onEnter: () => tailIn(M), onExit: () => tailOut(M) }); } }];
    const p = M.p; if (M.stage === 2 && p && !p.dead && !G.player.car && dist(G.player.x, G.player.z, p.x, p.z) < 2.6) return [{ label: 'TAKE HIS BAG', pri: 7, fn: () => { p.knock = 2.2; Snd.sfx('punch'); tailGot(M); } }];
    return [];
  },
  update(M, dt) {
    const pl = G.player, p = M.p;
    if (M.stage === 0) { obj(M, 'GET TO THE LA SIERRA FASHION CENTER'); return; }
    if (M.stage === 1 && inMall()) {
      if (!p || M.gone) { G.hud.gauge = null; G.creep = false; obj(M, 'HE WENT OUT TO THE LOT. GO AFTER HIM · ' + Math.ceil(M.left) + 'S'); M.left -= dt; if (M.left <= 0) MX.fail(M, 'HE GOT TO HIS CAR'); return; }
      if (p.dead || p.knock > 0) { MX.fail(M, 'NOT IN THE MIDDLE OF THE MALL'); return; }
      const d = dist(pl.x, pl.z, p.x, p.z), sp = Math.hypot(pl.vx || 0, pl.vz || 0), ahead = Math.abs(angWrap(angTo(p.x, p.z, pl.x, pl.z) - p.a)) < 0.8;
      const crowd = sp < 3 && G.peds.some(q => q !== p && q.room && !q.dead && q.kind === 'customer' && dist2(q.x, q.z, pl.x, pl.z) < 4.5), sees = d < 12 && ahead && !crowd && rayHit(p.x, p.z, pl.x, pl.z, 1.05) >= 0.99;
      if (G.inside.panic) M.sus = 100; else if (G.inside.t < 4.5) M.sus = 0; else if (sees) M.sus += (44 - d * 2.3) * dt; else if (d < 2.6) M.sus += 34 * dt; else if (sp > 3 && d < 8) M.sus += 22 * dt; else M.sus = Math.max(0, M.sus - 9 * dt);
      M.far = d > 20 ? M.far + dt : 0;
      if (M.sus >= 100) { MX.fail(M, 'HE MADE YOU AND DISAPPEARED IN THE CROWD'); return; }
      if (M.far > 9) { MX.fail(M, 'YOU LOST HIM IN THE CROWD'); return; }
      G.hud.gauge = { label: sees ? 'HE\'S LOOKING RIGHT AT YOU' : crowd ? 'BLENDING IN' : p.looking ? 'HE\'S LOOKING AROUND' : 'SUSPICION', k: M.sus / 100, col: sees || M.sus > 65 ? '#ff4a4a' : M.sus > 30 ? '#ffd23a' : '#7dff8a' };
      if (M.mk) moveMark(M.mk, p.x, p.z);
      obj(M, M.far > 1 ? 'YOU\'RE LOSING HIM. GET CLOSER' : 'FOLLOW HIM: ' + M.h[0] + ', ' + M.tp[0] + '. DON\'T GET SEEN');
      return;
    }
    if (M.stage === 2) {
      if (p.dead || (p.knock > 0 && !M.took)) { tailGot(M); return; }
      if (p.state === 'flee') p.state = 'stand';
      moveMark(M.mark, p.x, p.z); obj(M, 'TAKE THE BAG BEFORE HE GETS TO HIS CAR');
      if (dist2(p.x, p.z, M.car.x, M.car.z) < 9) MX.fail(M, 'HE DROVE OFF WITH IT');
      return;
    }
    if (M.stage === 3) { obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.pay, { lines: [['boss', pick(['He never saw you. That\'s how you do it.', 'It\'s all here. Good eyes.'])]] }); }
  },
  cleanup(M) { G.hud.gauge = null; G.creep = false; dropMark(M.mk); },
};
function tailIn(M) {
  M.stage = 1; G.creep = true; const rm = ROOMS.mall, far = rm.walk.filter(q => Math.hypot(q[0], q[1] - 10) > 9 && Math.hypot(q[0], q[1] - 10) < 17), s = pick(far);
  const p = M.p = roomPed('owner', ...L(rm, s), M.look, { state: 'walk2', cash: 0 }); bagOn(p, '#6a4a2a'); M.mk = inMark(p.x, p.z, 0xff5a5a);
  const stops = []; let last = s; for (let i = 0; i < 6; i++) { const o = rm.walk.filter(q => { const d = Math.hypot(q[0] - last[0], q[1] - last[1]); return d > 8 && d < 22 && !stops.includes(q); }); last = pick(o.length ? o : rm.walk); stops.push(last); }
  p.i = 0; p.wait = 0.5; p.chk = rand(5, 8); p.a = Math.PI;
  p.brain = (p, dt, A) => {
    if (M.gone) return;
    if (p.turn > 0) { p.turn -= dt; p.looking = true; p.a += angWrap(p.turnTo - p.a) * Math.min(1, dt * 7); return; }   // checks behind him
    if (p.wait > 0) { p.wait -= dt; p.looking = true; p.a += Math.sin(p.t * 1.1) * dt * 1.5; return; }                    // stops and looks around
    p.looking = false; p.chk -= dt; if (p.chk <= 0) { p.chk = rand(5, 9); p.turn = 1.5; p.turnTo = p.a + Math.PI + rand(-0.4, 0.4); return; }
    const out = p.i >= stops.length, [x, z] = out ? [rm.ox, rm.oz + rm.d / 2 + 0.6] : L(rm, stops[p.i]);
    if (out && p.z > rm.oz + rm.d / 2 - 0.9) { M.gone = true; M.left = 15; dropMark(M.mk); M.mk = null; removePerson(p); toast('HE\'S HEADING FOR THE PARKING LOT', '#ffd23a'); return; }
    if (!out && dist2(p.x, p.z, x, z) < 1) { p.i++; p.wait = rand(1.8, 3.6); return; }
    A.walk(x, z, 2);
  };
  p.onHit = () => { M.sus = 100; };
  toast(G.dev === 'key' ? 'YOU\'RE WALKING. HOLD SHIFT TO RUN (HE\'LL NOTICE)' : 'PUSH THE STICK LIGHTLY TO WALK. HE NOTICES RUNNING', '#ffd23a');
}
function tailOut(M) {
  G.hud.gauge = null; G.creep = false; dropMark(M.mk); M.mk = null; if (M.stage !== 1) return;
  if (!M.gone) { MX.fail(M, 'YOU WALKED OUT ON HIM'); return; }
  const D = mallDoor(), s = Math.random() < 0.5 ? -1 : 1; M.stage = 2;
  clearLot(D.x + s * 24, D.z - 27, 4);
  M.car = own(M, addCar('sedan', D.x + s * 24, D.z - 27, 0, { ai: 'parked', mission: true, noDespawn: true, color: '#3a3e4a' })); M.car.noEnter = true;
  const t = 15 - Math.max(0, M.left);   // he's been walking since he went out
  const k = Math.min(0.55, 0.22 + t * 0.03), x = D.x + s * 24 * k, z = D.z - 27 * k;
  M.p = own(M, addPerson('npc', x, z, M.look, { state: 'stand', home: [M.car.x, M.car.z], mission: true, noDespawn: true, cash: 0 })); M.p.homeSpd = 1.9; M.p.noFlee = true; M.p.noOffer = true; bagOn(M.p, '#6a4a2a');
  M.mark = addMark(x, z, 0xff3a3a);
}
function tailGot(M) { if (M.took) return; M.took = true; M.stage = 3; dropMark(M.mark); M.mark = null; Snd.sfx('cash'); toast('GOT THE BAG', '#7dff8a'); crime('mug', G.player.x, G.player.z); setHeat(Math.max(G.heat, 1)); }

// ---------------------------------------------------------------- CLOSING TIME (mid)
// Hide in the photo booth until the mall closes, then hit three shop safes past the night guards. Leave with what you've got.
const CT_SHOPS = ['vape', 'electronics', 'theater', 'clothes', 'deptstore', 'arcade', 'pretzel'];
const closing = {
  id: 'closing', giver: 'fixer', night: true,
  brief: () => [['fixer', pick(['Mall closes at ten. You don\'t. There\'s a photo booth nobody\'s used since 2009. Get in it.', 'Three shops, three little safes, a few guys with flashlights. Be inside when they lock up.'])]],
  start(M) { M.mark = addMark(mallDoor().x, mallDoor().z); M.stage = 0; waitForOpen(20); M.each = payOf(2300); M.list = CT_SHOPS.slice().sort(() => Math.random() - 0.5).slice(0, 3).map(id => ({ id, done: false, open: false, mk: null })); M.n = 0; },
  actions(M) {
    const pl = G.player, I = G.inside, rm = ROOMS.mall;
    if (!I) return M.stage === 0 && atDoor() ? [{ label: 'GO INSIDE THE MALL', pri: 6, fn: () => { waitForOpen(20); enterMall({ noShops: true, crowd: rm.crowd || 5, onEnter: () => { dropMark(M.mark); M.mark = inMark(...L(rm, rm.booth)); }, onExit: () => { if (M.stage === 0) { dropMark(M.mark); M.mark = addMark(mallDoor().x, mallDoor().z); } } }); } }] : [];
    if (I.kind === 'mall' && M.stage === 0) { const [x, z] = L(rm, rm.booth); if (dist(pl.x, pl.z, x, z) < 2) return [{ label: 'HIDE IN THE PHOTO BOOTH UNTIL THEY CLOSE', pri: 7, fn: () => { if (heatLevel() || I.panic) { toast('NOT WITH EVERYBODY LOOKING AT YOU', '#ff6a6a'); Snd.sfx('deny'); return; } dropMark(M.mark); M.mark = null; M.stage = 1; nightMall(M); } }]; return []; }
    if (I.kind === 'mall' && M.stage === 1) for (const q of M.list) { const P = shopPlace(q.id); if (!q.done && dist(pl.x, pl.z, P.x, P.z) < 1.8) return [q.open ? { label: 'GO BACK IN', pri: 6, fn: () => nightShop(M, q) } : { label: 'JIMMY THE GATE', pri: 6, fn: () => hold('JIMMYING THE GATE', pry(3), P.x, P.z, 2.2, () => { q.open = true; nightShop(M, q); }) }]; }
    const q = M.list.find(q => q.id === I.kind && !q.done);
    if (q && M.stage === 1) { const r = ROOMS[q.id], [x, z] = L(r, [r.safe[0], r.safe[1] + 1.2]); if (dist(pl.x, pl.z, x, z) < 1.9) return [{ label: 'CRACK THE SAFE', pri: 6, fn: () => hold('CRACKING THE SAFE', pry(6), x, z, 2.2, () => { q.done = true; M.n++; dropMark(q.mk); q.mk = null; Snd.sfx('cash'); toast('THE SAFE +' + fmt$(M.each), '#7dff8a'); }) }]; }
    return [];
  },
  update(M) {
    if (M.stage === 0) { obj(M, G.inside ? 'FIND THE PHOTO BOOTH (LEFT OF THE ENTRANCE)' : 'GET TO THE LA SIERRA FASHION CENTER'); return; }
    if (M.stage === 1 && G.inside) {
      if (!M.seen && G.peds.some(p => p.room && p.kind === 'guard' && p.hostile)) { M.seen = true; setHeat(Math.max(G.heat, 2)); toast('THE NIGHT GUARDS CALLED IT IN', '#ff6a6a'); }
      const left = M.list.filter(q => !q.done);
      obj(M, 'SAFES ' + M.n + '/3' + (left.length ? ' · ' + left.map(q => (BUSINESSES[q.id] || ROB_BIZ[q.id]).name).join(', ') : '') + (M.n ? M.n === 3 ? ' · GET OUT THE FRONT' : ' · LEAVE WHENEVER' : '')); return;
    }
    if (M.stage === 2) { obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.each * M.n, { partial: M.n < 3 ? M.n + ' OF 3 SAFES' : null, rows: [['SAFES', M.n + '/3']], lines: [['fixer', M.seen ? 'They saw you. But they didn\'t stop you.' : 'In and out like the cleaning crew. I love it.']] }); }
  },
  cleanup(M) { for (const q of M.list || []) { dropMark(q.mk); q.mk = null; } },
};
function nightMall(M) {
  G.save.clock = 23; const rm = ROOMS.mall;
  enterRoom('mall', mallDoor(), { closed: true, dim: true, noShops: true, guards: 0, spot: { x: rm.ox + rm.booth[0] + 0.6, z: rm.oz + rm.booth[1] - 0.6, a: Math.PI },
    onEnter: () => {
      for (const q of M.list) { dropMark(q.mk); q.mk = null; if (!q.done) { const P = shopPlace(q.id); q.mk = inMark(P.x, P.z); } }
      const pl = G.player, R1 = rm.guardRoute, n = G.save.level >= 20 ? 4 : 3, ids = R1.map((q, i) => i).filter(i => dist(pl.x, pl.z, ...L(rm, R1[i])) > 10);
      for (let i = 0; i < n; i++) { const k = ids.length ? ids[Math.floor(i * ids.length / n)] : i; const g = roomPed('guard', ...L(rm, R1[k]), SEC(), { weapon: 'pistol', cash: irand(20, 60), state: 'idle' }); g.hp = g.hpMax = 60; g.patrol = true; g.ri = (k + 1) % R1.length; if (M.seen) g.hostile = true; }
      if (!M.told) { M.told = true; toast('11:00 PM. THE MALL\'S CLOSED. THE GUARDS WALK A LOOP', '#9aaad8'); }
    },
    onExit: () => { for (const q of M.list) { dropMark(q.mk); q.mk = null; } if (M.n) M.stage = 2; else MX.fail(M, 'YOU LEFT WITH NOTHING'); } });
}
function nightShop(M, q) {
  for (const o of M.list) { dropMark(o.mk); o.mk = null; }
  enterRoom(q.id, shopPlace(q.id), { sub: true, closed: true, dim: true, guards: q.id === 'deptstore' ? 1 : 0, onEnter: () => { const r = ROOMS[q.id]; q.mk = inMark(...L(r, [r.safe[0], r.safe[1] + 1.2])); }, onExit: () => { dropMark(q.mk); q.mk = null; } });
}

// ---------------------------------------------------------------- BLACK FRIDAY (big)
// Everybody in La Sierra is fighting over the same TVs. Grab them one at a time and get them out the loading dock before
// security shows up. You're slower with a TV, and people will rip it out of your hands. You can hit them back.
function tvMesh() { const b = new MB(), F = frame(b, -0.62, -0.14, 0.62, 0.14); F.r(0, 0, 0, F.W, 0.8, F.D, '#c89a64', 0.025); F.pane(0.1, 0.1, 1.14, 0.7, F.D + 0.003, '#f4ead4'); F.r(0.16, 0.17, F.D - 0.01, 0.98, 0.64, F.D + 0.006, '#16171b', 0.01); F.pane(0.19, 0.2, 0.95, 0.61, F.D + 0.009, glow('#3a8ae8', 1.2)); F.x(-0.003, 0.36, -0.003, F.W + 0.003, 0.42, F.D + 0.003, '#e0482e'); F.pane(1.0, 0.5, 1.12, 0.66, F.D + 0.006, '#e0482e'); return new THREE.Mesh(b.geo(), VS); }
const friday = {
  id: 'friday', giver: 'fixer',
  brief: () => [['fixer', pick(['Black Friday at Harlow\'s. Doorbusters. I got a van at the loading dock and zero receipts.', 'You ever see a grown man bite somebody over a TV? You\'re about to. Get me as many as you can.'])]],
  start(M) { M.mark = addMark(mallDoor().x, mallDoor().z); M.stage = 0; waitForOpen(); M.each = payOf(2600); M.n = 0; M.clock = 75; },
  actions(M) {
    const pl = G.player, I = G.inside;
    if (!I) return M.stage === 0 && atDoor() ? [{ label: 'GO INSIDE THE MALL', pri: 6, fn: () => { waitForOpen(); enterMall({ noShops: true, crowd: 16, onEnter: () => { dropMark(M.mark); M.mark = inMark(shopPlace('deptstore').x, shopPlace('deptstore').z); }, onExit: () => { dropMark(M.mark); M.mark = null; if (M.stage === 0) M.mark = addMark(mallDoor().x, mallDoor().z); } }); } }] : [];
    if (I.kind === 'mall' && M.stage === 0) { const P = shopPlace('deptstore'); return dist(pl.x, pl.z, P.x, P.z) < 2.2 ? [{ label: 'PUSH INTO THE SALE', pri: 6, fn: () => { dropMark(M.mark); M.mark = null; M.stage = 1; enterRoom('deptstore', P, { sub: true, closed: true, smashOK: true, guards: 0, onEnter: () => fridayIn(M), onExit: () => fridayOut(M) }); } }] : []; }
    if (I.kind !== 'deptstore' || M.stage !== 1 || !M.tvs) return [];
    const rm = I.rm, [dx, dz] = L(rm, rm.dock);
    if (M.carry && dist(pl.x, pl.z, dx, dz) < 2) return [{ label: 'LOAD IT IN THE VAN', pri: 7, fn: () => { const t = M.carry; drop1(M); t.st = 'gone'; t.m.visible = false; M.n++; Snd.sfx('cash'); toast(M.n + (M.n === 1 ? ' TV' : ' TVS') + ' IN THE VAN +' + fmt$(M.each), '#7dff8a'); } }];
    if (!M.carry) { let b = null, bd = 1.9; for (const t of M.tvs) if (t.st === 'free') { const d = dist(pl.x, pl.z, t.x, t.z); if (d < bd) { bd = d; b = t; } } if (b) return [{ label: 'GRAB A TV', pri: 6, fn: () => hold('MINE!', 1.1, b.x, b.z, 2.3, () => { if (b.st !== 'free' || M.carry) { toast('TOO SLOW. SOMEBODY GOT IT', '#ff6a6a'); return; } b.st = 'you'; M.carry = b; G.carry = true; pl.m.root.add(b.m); b.m.position.set(0, 1, 0.45); b.m.rotation.set(0, 0, 0); Snd.sfx('click'); }) }];
      if (M.n && dist(pl.x, pl.z, dx, dz) < 2) return [{ label: 'GET OUT THROUGH THE LOADING DOCK', pri: 5, fn: () => { I.parent = null; I.place = mallDoor(); leaveRoom(); } }]; }
    return [];
  },
  update(M, dt) {
    if (M.stage === 0) { obj(M, G.inside ? 'GET TO HARLOW\'S DEPARTMENT STORE (LEFT SIDE)' : 'GET TO THE LA SIERRA FASHION CENTER'); return; }
    if (M.stage === 1 && G.inside && G.inside.kind === 'deptstore' && M.tvs) {
      M.grabT -= dt; const left = M.tvs.filter(t => t.st === 'free' || t.st === 'you').length;
      if (M.clock > 0) { M.clock -= dt; if (M.clock <= 0) { setHeat(Math.max(G.heat, 3)); toast('SECURITY! AND THE COPS ARE COMING', '#ff6a6a'); Snd.sfx('alarm'); const rm = G.inside.rm; for (let i = 0; i < 3; i++) { const g = roomPed('guard', rm.ox + (i - 1), rm.oz + rm.d / 2 - 1.2, SEC(), { state: 'idle' }); mallCop(g); g.hostile = true; } } }
      M.inT -= dt; if (M.inT <= 0 && M.clock > 0 && G.peds.filter(p => p.rush && !p.dead).length < 9) { M.inT = 2.5; rusher(M, true); }
      obj(M, (M.carry ? 'GET IT TO THE LOADING DOCK (BACK LEFT)' : left ? 'GRAB A TV' : 'NO TVS LEFT. GET OUT') + ' · ' + M.n + ' LOADED' + (M.clock > 0 ? ' · SECURITY IN ' + Math.ceil(M.clock) + 'S' : ' · SECURITY\'S HERE'));
      return;
    }
    if (M.stage === 2) { obj(M, G.inside ? 'GET OUT OF THE MALL' : heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.each * M.n, { partial: M.n < 3 ? 'ONLY ' + M.n + (M.n === 1 ? ' TV' : ' TVS') : null, rows: [['TVS', String(M.n)]], lines: [['fixer', M.n >= 5 ? 'How many arms do you HAVE? Beautiful.' : 'That\'s the Christmas spirit.']] }); }
  },
  cleanup(M) { drop1(M); dropMark(M.dk); for (const t of M.tvs || []) if (t.m.parent) t.m.parent.remove(t.m); },
};
function drop1(M) { const t = M.carry; M.carry = null; G.carry = false; if (!t) return; if (t.m.parent) t.m.parent.remove(t.m); R.scene.add(t.m); t.x = G.player.x; t.z = G.player.z; t.st = 'free'; t.m.position.set(t.x, 0.02, t.z); }
function fridayIn(M) {
  const rm = ROOMS.deptstore; M.grabT = 5; M.inT = 2; M.dk = inMark(...L(rm, rm.dock), 0x7dff8a);
  M.tvs = rm.tvs.map(q => { const m = tvMesh(), flr = q[2] === 0; m.position.set(rm.ox + q[0], flr ? 0.02 : 0.82, rm.oz + q[1]); m.rotation.y = rand(-0.2, 0.2); R.scene.add(m); return { x: rm.ox + q[0], z: rm.oz + q[1] + (flr ? 0 : 1.15), m, st: 'free' }; });
  for (let i = 0; i < 9; i++) rusher(M, false);
  Snd.sfx('scream', 0.6); toast('"THAT\'S MINE!" "LET GO!" "I WAS HERE FIRST!"', '#ffd23a');
}
function rusher(M, atFront) {
  const rm = ROOMS.deptstore, s = atFront ? [0, rm.d / 2 - 1.2] : pick(rm.walk), p = roomPed('owner', ...L(rm, [s[0] + rand(-0.6, 0.6), s[1]]), randomLook(), { state: 'walk2', cash: irand(20, 90) });
  p.rush = true; p.hp = p.hpMax = 35; p.goal = null;
  const letGo = () => { const t = p.tv; if (!t) return; p.tv = null; if (t.m.parent) t.m.parent.remove(t.m); R.scene.add(t.m); t.x = p.x; t.z = p.z; t.st = 'free'; t.m.position.set(p.x, 0.02, p.z); t.m.rotation.set(0, rand(0, 6), 0); };
  p.onHit = letGo; p.onDeath = letGo;
  const take = t => { t.st = p; p.tv = t; if (t.m.parent) t.m.parent.remove(t.m); p.m.root.add(t.m); t.m.position.set(0, 1, 0.45); t.m.rotation.set(0, 0, 0); };
  p.brain = (p, dt, A) => {
    const pl = G.player;
    if (p.tv) { const ex = [rm.ox, rm.oz + rm.d / 2 + 0.5]; if (p.z > rm.oz + rm.d / 2 - 1) { p.tv.st = 'gone'; if (p.tv.m.parent) p.tv.m.parent.remove(p.tv.m); p.tv = null; removePerson(p); return; } A.walk(ex[0], ex[1], 3.4); return; }
    // rips it out of your hands if you let them get close
    if (M.carry && A.d < 1.1) { p.pull = (p.pull || 0) + dt; if (p.pull > 0.4) { p.pull = 0; const t = M.carry; drop1(M); take(t); p.punch = 1; Snd.sfx('whiff'); G.shake = 0.15; toast(pick(['"GIMME THAT!"', '"MY KIDS NEED THIS!"', '"FINDERS KEEPERS!"']) + ' HIT THEM TO GET IT BACK', '#ff6a6a'); return; } } else p.pull = 0;
    if (M.grabT <= 0) { const f = M.tvs.filter(t => t.st === 'free' && dist2(t.x, t.z, p.x, p.z) < 2.6)[0]; if (f) { M.grabT = rand(6, 9); take(f); return; } }
    p.re = (p.re || 0) - dt; if (M.carry && p.re > 0.6 && A.d < 5) p.re = 0.6;   // the closest ones keep coming
    if (!p.goal || p.re <= 0 || dist2(p.x, p.z, p.goal[0], p.goal[1]) < 1.2) { const fr = M.tvs.filter(t => t.st === 'free'); p.re = rand(2, 4); p.goal = M.carry && A.d < 9 && Math.random() < 0.6 ? [pl.x, pl.z] : fr.length && Math.random() < 0.75 ? (t => [t.x, t.z])(pick(fr)) : L(rm, pick(rm.walk)); }
    A.walk(p.goal[0], p.goal[1], M.carry && A.d < 9 ? 4.8 : 3.7);
  };
}
function fridayOut(M) {
  drop1(M); dropMark(M.dk); M.dk = null; for (const t of M.tvs || []) if (t.m.parent) t.m.parent.remove(t.m); M.tvs = null;
  if (!M.n) { MX.fail(M, 'YOU LEFT WITHOUT A SINGLE TV'); return; }
  M.stage = 2; if (M.clock > 0) setHeat(Math.max(G.heat, 2));
}

// ---------------------------------------------------------------- THE WEEKEND TAKE (big)
// Every Sunday the guards walk the whole mall's cash from the office to an armored truck out front. Take it in between.
// Pull a gun and the guards shoot; the one with the bag runs for the truck. If he gets there, it's over.
const weekend = {
  id: 'weekend', giver: 'boss',
  brief: () => [['boss', pick(['A whole weekend of Christmas shoppers, in one bag. Three men with guns walk it across the mall. I want that bag.', 'They take the long way around the fountain, every time. Lazy men with a lot of money.'])]],
  start(M) { M.mark = addMark(mallDoor().x, mallDoor().z); M.stage = 0; waitForOpen(); M.pay = payOf(17000); M.n = G.save.level >= 30 ? 4 : 3; M.wait = 18; },
  actions(M) { return M.stage === 0 && atDoor() ? [{ label: 'GO INSIDE THE MALL', pri: 6, fn: () => { dropMark(M.mark); M.mark = null; M.stage = 1; waitForOpen(); enterMall({ noShops: true, guards: 2, crowd: 10, onEnter: () => weekendIn(M), onExit: () => weekendOut(M) }); } }] : []; },
  update(M, dt) {
    if (M.stage === 0) { obj(M, 'GET TO THE LA SIERRA FASHION CENTER'); return; }
    if (M.stage === 1 && G.inside) {
      const c = M.c;
      if (M.got) { obj(M, 'GET OUT OF THE MALL'); return; }
      if (M.bag) { obj(M, 'GRAB THE BAG'); return; }
      if (M.gone) { obj(M, 'HE\'S OUT THE DOOR WITH THE BAG. CATCH HIM · ' + Math.ceil(M.left) + 'S'); M.left -= dt; if (M.left <= 0) MX.fail(M, 'THE TRUCK LEFT WITH THE MONEY'); return; }
      if (M.wait > 0) { M.wait -= dt; obj(M, 'THE GUARDS LEAVE THE OFFICE IN ' + Math.ceil(M.wait) + 'S (FRONT LEFT). PICK YOUR SPOT'); if (M.wait <= 0) toast('HERE THEY COME. THE ONE IN THE MIDDLE HAS THE BAG', '#ffd23a'); return; }
      const pl = G.player; if (!M.hot && (G.inside.panic || M.crew.some(g => g.dead) || (isGun(pl.weapon) && pl.aimT > 0 && M.crew.some(g => dist(pl.x, pl.z, g.x, g.z) < 16)))) { M.hot = true; G.inside.panic = true; setHeat(Math.max(G.heat, 2)); toast('"GUN! GET THE BAG TO THE TRUCK!"', '#ff6a6a'); Snd.sfx('scream', 0.6); }
      if (c && M.mk) moveMark(M.mk, c.x, c.z);
      if (c && c.dead && !M.bag) { dropMark(M.mk); M.mk = null; M.bag = dropCash(c.x, c.z, 0, { env: true, label: 'THE WEEKEND TAKE', onPick: () => weekendGot(M) }); return; }
      obj(M, M.hot ? 'STOP THE ONE WITH THE BAG BEFORE HE GETS OUT' : 'TAKE OUT THE GUARD WITH THE BAG');
      return;
    }
    if (M.stage === 2) {
      const c = M.c, t = M.truck;
      if (M.bag) { obj(M, 'GRAB THE BAG'); return; }
      moveMark(M.mark, c.x, c.z); obj(M, 'STOP HIM BEFORE HE GETS TO THE TRUCK');
      if (c.dead) { M.bag = dropCash(c.x, c.z, 0, { env: true, label: 'THE WEEKEND TAKE', onPick: () => { weekendGot(M); M.stage = 3; } }); return; }
      c.knock = Math.min(c.knock || 0, 0.8); if (c.state === 'flee') c.state = 'stand';
      if (dist2(c.x, c.z, t.x, t.z) < 16) MX.fail(M, 'THE TRUCK LEFT WITH THE MONEY');
      return;
    }
    if (M.stage === 3) { obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE'); getAway(M, M.pay, { lines: [['boss', pick(['A whole weekend, in one bag. Merry Christmas to us.', 'They\'ll take the short way next time.'])]] }); }
  },
  cleanup(M) { dropMark(M.mk); },
};
function weekendGot(M) { M.got = true; M.bagged = true; dropMark(M.mark); M.mark = null; setHeat(Math.max(G.heat, 4)); Snd.sfx('cash'); toast('GOT THE WEEKEND TAKE. EVERY COP IN TOWN KNOWS', '#7dff8a'); }
function weekendIn(M) {
  const rm = ROOMS.mall, W = [[-14, 5], [-13.5, -8.6], [0, -8.8], [6.4, -3.4], [5.6, 5], [0, 9]], st = rm.office; M.crew = [];
  for (let i = 0; i < M.n; i++) {
    const p = roomPed('owner', ...L(rm, [st[0] + (i - 1) * 1.3, st[1] - 0.6]), SEC(), { state: 'walk2', weapon: 'pistol', cash: irand(40, 120), a: Math.PI }); p.hp = p.hpMax = i === 1 ? 140 : 100; p.i = 0; M.crew.push(p);
    const lag = (i === 1 ? 1.6 : i === 0 ? 0 : 3.2) + (i === 3 ? 1.4 : 0); p.lag = lag; p.m.gun.visible = i !== 1;
    p.onHit = () => { G.inside.panic = true; };
    p.brain = (p, dt, A) => {
      if (M.wait > 0) { p.a += angWrap(Math.PI - p.a) * dt * 3; return; }
      const run = i === 1;
      if (M.hot && !run) { fights(p, dt, A, true); return; }
      if (!M.hot && p.lag > 0) { p.lag -= dt; return; }
      const end = (run && M.hot) || p.i >= W.length, [x, z] = end ? [rm.ox, rm.oz + rm.d / 2 + 0.6] : L(rm, W[p.i]);
      if (run && M.hot) p.hostile = true;
      if (end && p.z > rm.oz + rm.d / 2 - 1) { if (run) { M.gone = true; M.left = 12; dropMark(M.mk); M.mk = null; } p.outside = true; removePerson(p); return; }
      if (!end && dist2(p.x, p.z, x, z) < 1) { p.i++; return; }
      A.walk(x, z, run && M.hot ? 4.3 : 1.9);
    };
  }
  M.c = M.crew[1]; bagOn(M.c, '#2a5a3a'); M.mk = inMark(M.c.x, M.c.z, 0xff5a5a);
}
function weekendOut(M) {
  dropMark(M.mk); M.mk = null; if (M.stage !== 1) return;
  if (M.got) { M.stage = 3; return; }
  if (!M.gone) { MX.fail(M, M.bag ? 'YOU LEFT THE BAG BEHIND' : 'YOU WALKED OUT ON THE MONEY'); return; }
  const D = mallDoor(), s = Math.random() < 0.5 ? -1 : 1; M.stage = 2;
  clearLot(D.x + s * 26, D.z - 24, 7);
  M.truck = own(M, addCar('armored', D.x + s * 26, D.z - 24, Math.PI / 2, { ai: 'parked', mission: true, noDespawn: true, color: '#5a6a5a' })); M.truck.noEnter = true;
  const k = Math.min(0.5, 0.25 + (12 - M.left) * 0.03); M.c = own(M, addPerson('npc', D.x + s * 26 * k, D.z - 24 * k, SEC(), { state: 'stand', home: [M.truck.x, M.truck.z], mission: true, noDespawn: true, cash: 60 })); M.c.homeSpd = M.hot ? 2.6 : 1.9; M.c.noFlee = true; M.c.noOffer = true; M.c.hp = M.c.hpMax = 110; bagOn(M.c, '#2a5a3a');
  const n = M.crew.filter((g, i) => i !== 1 && (g.outside || !g.dead)).length;
  for (let i = 0; i < n; i++) { const g = own(M, addPerson('gang', M.c.x + (i ? 2 : -2), M.c.z + 2, SEC(), { mission: true, noDespawn: true, weapon: 'pistol', cash: irand(40, 120) })); g.enemy = true; g.aggro = true; }
  M.mark = addMark(M.c.x, M.c.z, 0xff3a3a); setHeat(Math.max(G.heat, 2));
}

Object.assign(JOB_DEFS, { tail, closing, friday, weekend });

// ---------------------------------------------------------------- street opportunities at the mall (opps.js runs them)
// far away counts too, so you get more time to drive there
const lifeFor = (x, z) => Math.max(90, 60 + dist(G.player.car ? G.player.car.x : G.player.x, G.player.car ? G.player.car.z : G.player.z, x, z) / 5);
// SHOPLIFTER: a grown man with an armful of clothes and a mall cop right behind him. Take his bag.
export const shoplifter = ({ finish, end, money }) => ({
  setup(O) { const P = CITY.places.mall; if (!P || !mallOpen(hour())) return false; O.x = P.x; O.z = P.z; O.stage = 0; O.wait = 2; O.amt = money(800, 1800); O.life = lifeFor(P.x, P.z); O.msg = 'A SHOPLIFTER\'S ABOUT TO COME RUNNING OUT OF THE FASHION CENTER'; return true; },
  obj: O => O.stage === 0 ? 'GET TO THE FASHION CENTER\'S FRONT DOOR' : O.stage === 'run' ? 'CATCH THE SHOPLIFTER BEFORE THE MALL COP DOES' : 'GRAB THE BAG',
  update(O, dt) {
    const pl = G.player, [px, pz] = pl.car ? [pl.car.x, pl.car.z] : [pl.x, pl.z];
    if (O.stage === 0) {
      if (!near(O.x, O.z, 34)) return; O.wait -= dt; if (O.wait > 0) return;
      const p = O.p = addPerson('ped', O.x, O.z, Object.assign(randomLook(), { top: 'hoodie', shirt: '#c83a6a', hat: 'beanie', capCol: '#1a1a1e' }), { mission: true, noDespawn: true, cash: 0 }); O.owned.push(p); p.noOffer = true; bagOn(p, '#e85a9a');
      const c = O.cop = addPerson('ped', O.x + 0.6, O.z + 0.6, SEC(), { mission: true, noDespawn: true, cash: 20 }); O.owned.push(c); c.noOffer = true; c.tired = 0;
      O.dir = Math.random() < 0.5 ? -1 : 1; O.stage = 'run'; Snd.sfx('scream', 0.6); toast('"STOP! SECURITY! ...PLEASE?"', '#ffd23a'); return;
    }
    const p = O.p, c = O.cop;
    if (O.stage === 'run') {
      moveMark(O.mark, p.x, p.z); O.x = p.x; O.z = p.z; O.t = (O.t || 0) + dt;
      if (p.dead || p.knock > 0) { O.stage = 'bag'; const q = O.bag = dropCash(p.x + 0.7, p.z, 0, { env: true, label: 'GOT THE BAG', onPick: () => { G.save.cash += O.amt; O.bagged = true; if (!c.dead) { setHeat(Math.max(G.heat, 1)); toast('"THAT\'S NOT YOURS EITHER!" THE MALL COP CALLED IT IN', '#ff6a6a'); } } }); moveMark(O.mark, q.x, q.z); return; }
      // he runs out across the lot first, then away from whoever's after him
      p.state = 'flee'; p.flee = 3; const P = CITY.places.mall; if (O.t < 5) { p.fx = P.x - O.dir * 14; p.fz = P.z + 14; } else { p.fx = px; p.fz = pz; }
      c.tired += dt; if (!c.dead && c.tired < 22) { c.state = 'flee'; c.flee = 3; c.fx = 2 * c.x - p.x; c.fz = 2 * c.z - p.z; if (c.tired > 18) { c.tired = 99; c.state = 'walk'; toast('THE MALL COP\'S OUT OF BREATH', '#9aa0b8'); } }
      if (dist(p.x, p.z, px, pz) > 120) end(O, null, null, 'HE GOT AWAY WITH IT');
      return;
    }
    if (O.bagged) finish(O, fmt$(O.amt));
  }, track: O => O.stage !== 0,
});
// BAGS IN A CAR: somebody left the trunk open and went back for more. Empty it before they get back.
export const shopbags = ({ finish, end, money }) => ({
  setup(O) {
    const P = CITY.places.mall; if (!P || !mallOpen(hour())) return false; const s = Math.random() < 0.5 ? -1 : 1, x = P.x + s * (19.2 + irand(0, 4) * 3.2), z = P.z - 23.4;
    clearLot(x, z, 2.9);
    O.car = addCar(pick(['sedan', 'van', 'hatch']), x, z, 0, { ai: 'parked', mission: true, noDespawn: true }); O.owned.push(O.car); O.car.noEnter = true;
    O.x = x; O.z = z; O.n = 0; O.got = 0; O.clock = 24; O.stage = 0; O.life = lifeFor(x, z); O.msg = 'SOMEBODY LEFT A CAR FULL OF SHOPPING BAGS UNLOCKED AT THE FASHION CENTER'; return true;
  },
  obj: O => 'EMPTY THE CAR (' + O.n + '/4 BAGS)' + (O.engaged ? ' · THE OWNER\'S BACK IN ' + Math.ceil(Math.max(0, O.clock)) + 'S' : ''),
  actions(O) {
    const pl = G.player, c = O.car; if (O.stage !== 0 || G.inside || pl.car || O.n >= 4 || dist(pl.x, pl.z, c.x, c.z) > c.C.len / 2 + 1.6) return [];
    return [{ label: 'GRAB A SHOPPING BAG', pri: 6, fn: () => hold('DIGGING THROUGH THE TRUNK', 1.3, pl.x, pl.z, 2, () => { if (O.stage !== 0) return; const a = money(250, 550); O.n++; O.got += a; G.save.cash += a; Snd.sfx('cash', 0.6); toast(pick(['SNEAKERS', 'A GAME CONSOLE', 'PERFUME', 'A LEATHER JACKET', 'A BLENDER', 'HEADPHONES']) + ' +' + fmt$(a), '#7dff8a'); if (O.n >= 4) { O.stage = 1; finish(O, fmt$(O.got)); } }) }];
  },
  update(O, dt) {
    if (O.stage !== 0) return;
    if (O.car.dead || O.car.burning > 0) { end(O, null, null, 'THE CAR GOT WRECKED'); return; }
    if (!near(O.x, O.z, 26) && O.clock > 23) return;   // the clock starts when you're close
    O.clock -= dt; if (O.clock > 0) return;
    O.stage = 1; const p = addPerson('ped', O.x + 5, O.z + 9, randomLook(), { mission: true, noDespawn: true }); O.owned.push(p); scare(p, G.player.x, G.player.z); Snd.sfx('scream', 0.7); setHeat(Math.max(G.heat, 1)); toast('"THAT\'S MY CAR! SOMEBODY CALL THE COPS!"', '#ff6a6a');
    if (O.n) finish(O, fmt$(O.got)); else end(O, null, null, 'THE OWNER CAME BACK');
  }, track: O => O.engaged,
});
