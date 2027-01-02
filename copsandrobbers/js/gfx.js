// N64-style rendering: a low-res WebGL render scaled up, flat-shaded low-poly models,
// small blurry textures drawn in code, distance fog, blob shadows.
import * as THREE from './three.min.js';
import { G, rand, pick } from './state.js';
import { CARS } from './config.js';

export { THREE };
export const R = { renderer: null, scene: null, camera: null, canvas: null, RH: 400 };

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 190);
  R.renderer = renderer; R.scene = scene; R.camera = camera; R.canvas = canvas;
  scene.fog = new THREE.Fog(0x8a8e94, 40, 170);
  scene.background = new THREE.Color(0x8a8e94);
  R.hemi = new THREE.HemisphereLight(0xd8dce4, 0x4a4038, 1.15);
  R.sun = new THREE.DirectionalLight(0xffe8d0, 1.25);
  R.sun.position.set(60, 120, 40);
  scene.add(R.hemi, R.sun);
  // your car's headlights at night: one real spotlight that lights the road, buildings and people ahead
  R.head = new THREE.SpotLight(0xfff2d0, 0, 46, 0.62, 0.55, 0.6);
  R.head.visible = false; scene.add(R.head, R.head.target);
  resize();
}
// internal resolution: ~400 lines tall (N64 ran 240), width follows the screen shape
export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const RH = R.RH = h < 500 ? 360 : 420, RW = Math.round(RH * w / h);
  R.renderer.setSize(RW, RH, false);
  R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- time of day
// light for the time of day. k: 0 = night, 1 = full day; warm: 0..1 how much dawn / dusk orange to add
const cA = new THREE.Color(), cB = new THREE.Color(), cW = new THREE.Color();
const mix = (a, b, k, w, wc) => cA.setHex(a).lerp(cB.setHex(b), k).lerp(cW.setHex(wc), w);
export function setDaylight(k, warm = 0) {
  G.dayK = k; G.night = k < 0.35;
  const f = mix(0x0b0f1e, 0x8a8e94, k, warm * 0.55, 0xd08a62);
  R.scene.fog.color.copy(f); R.scene.background.copy(f);
  // night: dark blue, but readable (brighter sky glow and moonlight, fog pushed out down the block)
  R.scene.fog.near = 35 + 5 * k; R.scene.fog.far = 150 + 20 * k;
  R.hemi.intensity = 0.8 + 0.35 * k; R.hemi.color.copy(mix(0x7a8ac0, 0xd8dce4, k, warm * 0.35, 0xe8a880));
  R.sun.intensity = 0.5 + 0.75 * k; R.sun.color.copy(mix(0x9aaad8, 0xffe8d0, k, warm * 0.6, 0xff9a5a));
  const lit = Math.max(0, Math.min(1, (0.6 - k) / 0.35));   // windows + street lamps come on as it gets dark
  for (const m of MAT.glow) m.emissiveIntensity = lit;
  for (const m of MAT.pools) m.visible = lit > 0.5;
  for (const m of MAT.lamps) m.color.setHex(lit > 0.5 ? 0xfff0b0 : 0x8a8a80);
}
// the day / night value for a clock hour (0-24): dawn 5-7, day 7-18, dusk 18-20, night 20-5
export function dayOf(h) {
  if (h >= 7 && h < 18) return [1, 0];
  if (h >= 5 && h < 7) { const k = (h - 5) / 2; return [k, Math.sin(k * Math.PI)]; }
  if (h >= 18 && h < 20) { const k = 1 - (h - 18) / 2; return [k, Math.sin(k * Math.PI)]; }
  return [0, 0];
}
export function setTimeOfDay(night) { setDaylight(night ? 0 : 1); }   // old callers

// ---------------------------------------------------------------- textures (canvas, tiny, bilinear like an N64)
function tex(w, h, draw, rep = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, w, h, n, cols) { for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 1); } }

// windows: one tile = 1 floor x 1 bay (4 world units square)
function windowTex(base, frame, glass, lit, emissive) {
  return tex(32, 32, (g, w, h) => {
    g.fillStyle = emissive ? '#000' : base; g.fillRect(0, 0, w, h);
    if (!emissive) speckle(g, w, h, 60, ['rgba(0,0,0,.12)', 'rgba(255,255,255,.06)']);
    // 2 windows per tile
    for (let i = 0; i < 2; i++) {
      const x = 3 + i * 16;
      const on = Math.random() < lit;
      if (emissive) { g.fillStyle = on ? pick(['#ffe2a0', '#fff4c8', '#ffd080', '#c8e0ff']) : '#000'; g.fillRect(x + 1, 9, 9, 13); continue; }
      g.fillStyle = frame; g.fillRect(x, 8, 11, 15);
      g.fillStyle = on ? '#e8d8a0' : glass; g.fillRect(x + 1, 9, 9, 13);
      g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(x + 1, 9, 3, 13);
    }
  });
}
export const TEX = {};
export const MAT = { glow: [], lamps: [], pools: [] };
export function buildTextures() {
  // a shared random seed per run isn't needed; buildings look different through tint + texture
  TEX.tower = windowTex('#8a8e96', '#3a3e46', '#2a3848', 0.12);
  TEX.towerE = windowTex(0, 0, 0, 0.35, true);
  TEX.glass = tex(32, 32, (g, w, h) => { g.fillStyle = '#3a5068'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e2a38'; g.fillRect(0, 0, w, 2); g.fillRect(0, 16, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(16, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(3, 3, 5, 12); g.fillRect(19, 19, 5, 12); });
  TEX.glassE = windowTex(0, 0, 0, 0.25, true);
  TEX.brick = tex(32, 32, (g, w, h) => {
    g.fillStyle = '#7a4434'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a3026';
    for (let y = 0; y < h; y += 4) { g.fillRect(0, y, w, 1); for (let x = (y / 4) % 2 ? 4 : 0; x < w; x += 8) g.fillRect(x, y, 1, 4); }
    speckle(g, w, h, 90, ['#8a5040', '#6a3a2c', '#9a5a48']);
    // a window per tile
    g.fillStyle = '#2a2420'; g.fillRect(9, 8, 14, 16); g.fillStyle = '#3a4048'; g.fillRect(10, 9, 12, 14); g.fillStyle = '#56606a'; g.fillRect(10, 9, 5, 14);
  });
  TEX.brickE = tex(32, 32, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); if (Math.random() < 0.5) { g.fillStyle = '#ffcf80'; g.fillRect(10, 9, 12, 14); } });
  TEX.stucco = tex(32, 32, (g, w, h) => {
    g.fillStyle = '#a89a84'; g.fillRect(0, 0, w, h); speckle(g, w, h, 140, ['#988a74', '#b8aa94', '#8a7e6a']);
    g.fillStyle = '#4a4a44'; g.fillRect(9, 9, 14, 14); g.fillStyle = '#6a7078'; g.fillRect(10, 10, 12, 12); g.fillStyle = '#3a3a36'; g.fillRect(15, 10, 1, 12); g.fillRect(10, 15, 12, 1);
    g.fillStyle = 'rgba(40,30,20,.25)'; g.fillRect(0, 26, w, 6);
  });
  TEX.concrete = tex(32, 32, (g, w, h) => { g.fillStyle = '#8a8a86'; g.fillRect(0, 0, w, h); speckle(g, w, h, 160, ['#7a7a76', '#9a9a96', '#6a6a68']); });
  TEX.roof = tex(16, 16, (g, w, h) => { g.fillStyle = '#4a4a4c'; g.fillRect(0, 0, w, h); speckle(g, w, h, 50, ['#3a3a3c', '#5a5a5c']); });
  TEX.asphalt = tex(32, 32, (g, w, h) => { g.fillStyle = '#34353a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 200, ['#2a2b30', '#3e3f44', '#46474c', '#26272a']); });
  TEX.sidewalk = tex(32, 32, (g, w, h) => { g.fillStyle = '#8e8c86'; g.fillRect(0, 0, w, h); speckle(g, w, h, 120, ['#7e7c76', '#9e9c96']); g.fillStyle = '#6e6c66'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(0, 16, w, 1); g.fillRect(16, 0, 1, h); });
  TEX.grass = tex(32, 32, (g, w, h) => { g.fillStyle = '#4a5a32'; g.fillRect(0, 0, w, h); speckle(g, w, h, 260, ['#3e4e2a', '#56663a', '#5e6e40', '#44502c']); });
  TEX.dirt = tex(32, 32, (g, w, h) => { g.fillStyle = '#6a5a44'; g.fillRect(0, 0, w, h); speckle(g, w, h, 220, ['#5a4a36', '#7a6a52', '#4e4232']); });
  TEX.line = tex(16, 16, (g, w, h) => { g.fillStyle = '#d8c040'; g.fillRect(0, 0, w, h); });
  TEX.shadow = tex(32, 32, (g, w, h) => { const r = g.createRadialGradient(16, 16, 2, 16, 16, 15); r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  TEX.blood = tex(32, 32, (g, w, h) => { g.fillStyle = '#6e0010'; g.beginPath(); for (let i = 0; i < 9; i++) { g.moveTo(16, 16); g.arc(16 + rand(-6, 6), 16 + rand(-6, 6), rand(3, 8), 0, 7); } g.fill(); }, false);
  TEX.sign = {};
}
// interiors: bright, no city fog
export function setInside(on, dim) {
  if (!on) { const [k, w] = dayOf(G.save ? G.save.clock || 8 : 8); setDaylight(k, w); return; }
  R.scene.fog.color.setHex(0x14120e); R.scene.background.setHex(0x14120e);
  R.scene.fog.near = 30; R.scene.fog.far = 90;
  R.hemi.intensity = dim ? 0.55 : 1.35; R.hemi.color.setHex(0xfff6e8); R.sun.intensity = 0.55; R.sun.color.setHex(0xffffff);
}
export function tileTex() {
  if (!TEX.tile) TEX.tile = tex(32, 32, (g, w, h) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#c8c4b8' : '#e8e4d8'; g.fillRect(x * 16, y * 16, 16, 16); } speckle(g, w, h, 60, ['rgba(0,0,0,.08)']); });
  return TEX.tile;
}
// sign boards drawn on demand
// hi = a sharper board for long names, shaped w:h like the sign it goes on
export function signTex(text, bg, fg, hi) {
  if (hi) return tex(512, Math.round(512 / hi), (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.globalAlpha = 0.6; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); g.globalAlpha = 1;
    let q = h * 0.62; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold ' + q + 'px Georgia, serif'; while (g.measureText(text).width > w - 36 && q > 12) { q--; g.font = 'bold ' + q + 'px Georgia, serif'; }
    g.fillText(text, w / 2, h / 2 + 2);
  }, false);
  return tex(128, 32, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 4, w, 4);
    g.fillStyle = fg; g.font = 'bold 18px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let s = 18; while (g.measureText(text).width > w - 10 && s > 9) { s--; g.font = 'bold ' + s + 'px monospace'; }
    g.fillText(text, w / 2, h / 2);
  }, false);
}

// ---------------------------------------------------------------- MeshBuilder: boxes + quads into one geometry
// UVs are in world units / tile, so textures tile at a fixed size on every building.
export class MB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  quad(a, b, c, d, nrm, uv, col) {
    // a,b,c,d counter-clockwise from outside; uv: [u0,v0,u1,v1]
    const [u0, v0, u1, v1] = uv;
    const P = [a, b, c, a, c, d], U = [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]];
    for (let i = 0; i < 6; i++) { this.p.push(P[i][0], P[i][1], P[i][2]); this.n.push(nrm[0], nrm[1], nrm[2]); this.u.push(U[i][0], U[i][1]); this.c.push(col.r, col.g, col.b); }
  }
  // axis-aligned box; tile = world units per texture repeat (0 = stretch once); faces: which faces to add
  box(x0, y0, z0, x1, y1, z1, color, tile = 0, faces = 'nsewtb', vOff = 0) {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color);
    const tu = (a, b) => tile ? [a / tile, b / tile] : [0, 1];
    const W = x1 - x0, H = y1 - y0, D = z1 - z0;
    const vh = tile ? [vOff / tile, (vOff + H) / tile] : [0, 1];
    if (faces.includes('s')) { const [ua, ub] = tile ? [x0 / tile, x1 / tile] : [0, 1]; this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [ua, vh[0], ub, vh[1]], col); }
    if (faces.includes('n')) { const [ua, ub] = tile ? [-x1 / tile, -x0 / tile] : [0, 1]; this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [ua, vh[0], ub, vh[1]], col); }
    if (faces.includes('e')) { const [ua, ub] = tile ? [-z1 / tile, -z0 / tile] : [0, 1]; this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [ua, vh[0], ub, vh[1]], col); }
    if (faces.includes('w')) { const [ua, ub] = tile ? [z0 / tile, z1 / tile] : [0, 1]; this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [ua, vh[0], ub, vh[1]], col); }
    if (faces.includes('t')) { const t = tile || 1; this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / t, -z1 / t, x1 / t, -z0 / t], col); }
    if (faces.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, 1, 1], col);
    void W; void D;
  }
  // flat ground rectangle at height y
  flat(x0, z0, x1, z1, y, color, tile) { const col = new THREE.Color(color); const t = tile || 1; this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / t, -z1 / t, x1 / t, -z0 / t], col); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.p.length === 0; }
}

// ---------------------------------------------------------------- shared materials for actors
export const VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);
let shadowMat = null;
export function blobShadow(size) {
  if (!shadowMat) shadowMat = new THREE.MeshBasicMaterial({ map: TEX.shadow, transparent: true, depthWrite: false, fog: true });
  const m = new THREE.Mesh(shadowGeo, shadowMat); m.scale.set(size, 1, size); m.position.y = 0.03; m.renderOrder = 1;
  return m;
}

// ---------------------------------------------------------------- people
// A person is a group of 6 parts that swing: legs at the hips, arms at the shoulders.
// look: { gender, skin, hair, hairCol, shirt, pants, top, hat, face, neck, shoes, cop, rival, gang }
function partGeo(build) { const b = new MB(); build(b); return b.geo(); }
// a guard dog, built with the same parts as a person (legs = front legs, arms = back legs) so the walk animation works
function makeDog(L) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const c = L.coat || '#3a2a1e', c2 = L.coat2 || '#8a6a44';
  body.add(new THREE.Mesh(partGeo(b => { b.box(-0.15, 0.42, -0.42, 0.15, 0.72, 0.36, c); b.box(-0.12, 0.42, -0.1, 0.12, 0.5, 0.3, c2); b.box(-0.04, 0.62, -0.62, 0.04, 0.68, -0.42, c); }), VC));
  const head = new THREE.Group(); head.position.set(0, 0.7, 0.36); body.add(head);
  head.add(new THREE.Mesh(partGeo(b => { b.box(-0.12, -0.02, -0.06, 0.12, 0.22, 0.2, c); b.box(-0.07, -0.02, 0.2, 0.07, 0.11, 0.38, c2); b.box(-0.03, 0.06, 0.38, 0.03, 0.11, 0.4, '#111'); b.box(-0.12, 0.22, -0.02, -0.05, 0.34, 0.06, c); b.box(0.05, 0.22, -0.02, 0.12, 0.34, 0.06, c); b.box(-0.09, 0.12, 0.201, -0.04, 0.16, 0.205, '#e8c030'); b.box(0.04, 0.12, 0.201, 0.09, 0.16, 0.205, '#e8c030'); }), VC));
  const leg = (x, z) => { const g = new THREE.Group(); g.position.set(x, 0.45, z); g.add(new THREE.Mesh(partGeo(b => b.box(-0.05, -0.45, -0.05, 0.05, 0, 0.05, c)), VC)); body.add(g); return g; };
  const legL = leg(-0.1, 0.26), legR = leg(0.1, 0.26), armL = leg(-0.1, -0.32), armR = leg(0.1, -0.32);
  const gun = new THREE.Group(); gun.visible = false;
  const shadow = blobShadow(0.7); root.add(shadow);
  return { root, body, head, legL, legR, armL, armR, gun, shadow, look: L };
}
export function makePerson(look) {
  if (look && look.dog) return makeDog(look);
  const L = Object.assign({ gender: 'm', skin: '#c68a5e', hair: 'short', hairCol: '#1a1410', shirt: '#7a1e1e', pants: '#2a3048', shoes: '#1a1a1a', top: null, hat: null, face: null, neck: null }, look);
  const f = L.gender === 'f';
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);       // body tilts for death / knockdown
  const sw = f ? 0.21 : 0.25;                            // half shoulder width
  const topCol = L.top === 'hoodie' ? L.shirt : L.top === 'leather' ? '#1e1a18' : L.top === 'track' ? L.shirt : L.shirt;
  const sleeve = L.top === 'leather' ? '#1e1a18' : L.top ? topCol : (L.cop || L.rival ? topCol : L.skin);
  // torso
  const torso = new THREE.Mesh(partGeo(b => {
    b.box(-sw, 0.92, -0.14, sw, 1.5, 0.14, topCol);
    if (f) b.box(-0.2, 0.9, -0.15, 0.2, 1.02, 0.15, L.pants);                 // hips
    if (L.top === 'leather') b.box(-0.06, 1.1, 0.141, 0.06, 1.48, 0.15, L.shirt);  // shirt peeking out
    if (L.top === 'track') { b.box(-sw - 0.001, 1.0, -0.141, -sw + 0.04, 1.5, 0.141, '#e8e8e8'); b.box(sw - 0.04, 1.0, -0.141, sw + 0.001, 1.5, 0.141, '#e8e8e8'); }
    if (L.top === 'hoodie') b.box(-0.18, 1.38, -0.2, 0.18, 1.52, -0.13, topCol);  // hood on the back
    if (L.neck === 'chain') b.box(-0.09, 1.3, 0.141, 0.09, 1.34, 0.155, '#e8c030');
    if (L.cop || L.rival) { b.box(-0.17, 1.32, 0.141, -0.07, 1.4, 0.16, '#e8c030'); b.box(-sw, 0.9, -0.15, sw, 0.97, 0.15, '#1a1a1a'); }   // badge + belt
    if (L.rival) b.box(-0.04, 1.1, 0.141, 0.04, 1.47, 0.155, '#5a1e1e');                                  // tie
    if (L.gang) b.box(-sw, 1.2, -0.145, sw, 1.28, 0.145, L.gang);
    // neck
    b.box(-0.07, 1.5, -0.06, 0.07, 1.56, 0.06, L.skin);
  }), VC);
  body.add(torso);
  // head
  const head = new THREE.Group(); head.position.y = 1.56; body.add(head);
  const hm = new THREE.Mesh(partGeo(b => {
    b.box(-0.15, 0, -0.15, 0.15, 0.3, 0.15, L.skin);
    b.box(-0.09, 0.15, 0.151, -0.04, 0.19, 0.155, '#111'); b.box(0.04, 0.15, 0.151, 0.09, 0.19, 0.155, '#111');   // eyes
    b.box(-0.05, 0.06, 0.151, 0.05, 0.08, 0.155, '#5a2a22');                                                          // mouth
    const hc = L.hairCol;
    if (!L.hat || L.hat === 'none') {
      if (L.hair === 'short') { b.box(-0.16, 0.24, -0.16, 0.16, 0.34, 0.16, hc); b.box(-0.16, 0.1, -0.16, 0.16, 0.25, -0.1, hc); }
      if (L.hair === 'buzz') b.box(-0.155, 0.26, -0.155, 0.155, 0.31, 0.155, hc);
      if (L.hair === 'long') { b.box(-0.17, 0.22, -0.17, 0.17, 0.35, 0.17, hc); b.box(-0.17, -0.18, -0.17, 0.17, 0.25, -0.06, hc); b.box(-0.17, -0.05, -0.06, -0.15, 0.25, 0.08, hc); b.box(0.15, -0.05, -0.06, 0.17, 0.25, 0.08, hc); }
      if (L.hair === 'bun') { b.box(-0.16, 0.24, -0.16, 0.16, 0.33, 0.16, hc); b.box(-0.08, 0.3, -0.16, 0.08, 0.42, -0.04, hc); }
    }
    if (L.hat === 'cap') { b.box(-0.165, 0.24, -0.165, 0.165, 0.36, 0.165, L.capCol || '#1e3a6a'); b.box(-0.14, 0.24, 0.165, 0.14, 0.27, 0.32, L.capCol || '#1e3a6a'); }
    if (L.hat === 'beanie') b.box(-0.17, 0.2, -0.17, 0.17, 0.38, 0.17, L.capCol || '#2a2a2e');
    if (L.hat === 'police') { b.box(-0.17, 0.24, -0.17, 0.17, 0.36, 0.17, '#1a2a4a'); b.box(-0.15, 0.24, 0.17, 0.15, 0.27, 0.27, '#111'); b.box(-0.03, 0.29, 0.171, 0.03, 0.34, 0.175, '#e8c030'); }
    if (L.face === 'shades') b.box(-0.13, 0.13, 0.152, 0.13, 0.21, 0.17, '#0a0a0a');
    if (L.gang && !L.hat) b.box(-0.165, 0.22, -0.165, 0.165, 0.3, 0.165, L.gang);   // bandana
  }), VC);
  head.add(hm);
  // limbs
  const limb = (x, y, w, len, col, col2, hand) => {
    const g = new THREE.Group(); g.position.set(x, y, 0);
    g.add(new THREE.Mesh(partGeo(b => { b.box(-w, -len, -w, w, 0, w, col); if (col2) b.box(-w - 0.002, -len * 0.45, -w - 0.002, w + 0.002, 0, w + 0.002, col2); if (hand) b.box(-w * 0.9, -len - 0.08, -w * 0.9, w * 0.9, -len, w * 0.9, hand); }), VC));
    body.add(g); return g;
  };
  const legL = limb(-0.11, 0.92, 0.1, 0.92, L.pants, null, L.shoes);
  const legR = limb(0.11, 0.92, 0.1, 0.92, L.pants, null, L.shoes);
  const armL = limb(-sw - 0.08, 1.48, 0.075, 0.56, L.top || L.cop || L.rival ? sleeve : L.skin, L.top || L.cop || L.rival ? null : topCol, L.skin);
  const armR = limb(sw + 0.08, 1.48, 0.075, 0.56, L.top || L.cop || L.rival ? sleeve : L.skin, L.top || L.cop || L.rival ? null : topCol, L.skin);
  // gun in the right hand (hidden unless armed)
  const gun = new THREE.Mesh(partGeo(b => { b.box(-0.04, -0.7, -0.02, 0.04, -0.6, 0.3, '#1a1a1e'); b.box(-0.035, -0.72, -0.02, 0.035, -0.6, 0.06, '#2a2a2e'); }), VC);
  gun.visible = false; armR.add(gun);
  const shadow = blobShadow(0.9); root.add(shadow);
  return { root, body, head, legL, legR, armL, armR, gun, shadow, look: L };
}
// walk/run cycle. k = speed 0..1, ph = phase, aim = arm out
export function animPerson(m, ph, k, aim, punch) {
  const s = Math.sin(ph) * 0.75 * k;
  m.legL.rotation.x = s; m.legR.rotation.x = -s;
  m.armL.rotation.x = -s * 0.8;
  if (punch > 0) { m.armR.rotation.x = -Math.PI / 2 * Math.sin(Math.min(1, punch) * Math.PI); }
  else if (aim) { m.armR.rotation.x = -Math.PI / 2 + 0.05; m.armL.rotation.x = aim === 2 ? -Math.PI / 2 + 0.25 : m.armL.rotation.x; m.armL.rotation.y = aim === 2 ? 0.5 : 0; }
  else { m.armR.rotation.x = s * 0.8; m.armL.rotation.y = 0; }
  m.body.position.y = Math.abs(Math.cos(ph)) * 0.05 * k;
}
export function setHandsUp(m) { m.armL.rotation.set(Math.PI * 0.95, 0, 0.2); m.armR.rotation.set(Math.PI * 0.95, 0, -0.2); m.legL.rotation.x = m.legR.rotation.x = 0; }
export function disposeGroup(g) { g.traverse(o => { if (o.geometry && o.geometry !== shadowGeo && !o.userData.shared) o.geometry.dispose(); }); }

// ---------------------------------------------------------------- cars
// one mesh (body, cabin, wheels, lights) + a cop light bar mesh that flashes
const carGeoCache = {};
export function makeCar(type, color) {
  const C = CARS[type];
  const key = type + color;
  let geo = carGeoCache[key];
  if (!geo) {
    const b = new MB(), l = C.len / 2, w = C.wid / 2, y0 = 0.32, y1 = y0 + C.bodyH;
    const col = new THREE.Color(color), dark = col.clone().multiplyScalar(0.55);
    const glass = type === 'unmarked' ? '#101418' : '#1c2a36';
    const cop = type === 'cruiser';
    const armored = type === 'armored';
    b.box(-w, y0, -l, w, y1, l, cop ? '#e8e8e8' : col);                                  // body
    if (cop) { b.box(-w - 0.002, y0 + 0.05, -l * 0.42, w + 0.002, y1 - 0.12, l * 0.35, '#141418'); }   // black door band
    b.box(-w + 0.02, y0 - 0.02, -l - 0.04, w - 0.02, y0 + 0.2, l + 0.04, '#2a2a2a');     // bumpers
    // cabin (cabOff shifts it toward the back for pickups etc.)
    const cl = l * C.cabL * 2, cz = l * C.cabOff;
    const cz0 = cz - cl / 2, cz1 = cz + cl / 2;
    b.box(-w + 0.12, y1, cz0, w - 0.12, y1 + C.cabH, cz1, glass);
    b.box(-w + 0.1, y1 + C.cabH - 0.06, cz0 - 0.02, w - 0.1, y1 + C.cabH + 0.02, cz1 + 0.02, cop ? '#e8e8e8' : dark);   // roof
    b.box(-w + 0.11, y1, cz1 - 0.08, -w + 0.2, y1 + C.cabH - 0.06, cz1, cop ? '#e8e8e8' : dark); b.box(w - 0.2, y1, cz1 - 0.08, w - 0.11, y1 + C.cabH - 0.06, cz1, cop ? '#e8e8e8' : dark);   // pillars
    if (C.bed) { b.box(-w + 0.05, y1, -l + 0.1, w - 0.05, y1 + 0.12, cz0 - 0.15, '#1a1a1a'); }
    // armored truck: a tall steel box behind the cab, back doors, a gold stripe
    if (armored) {
      const by = y1 + 1.35;
      b.box(-w + 0.04, y1, -l + 0.08, w - 0.04, by, cz0 - 0.08, '#5a6a5a');
      b.box(-w + 0.02, y1 + 0.5, -l + 0.1, w - 0.02, y1 + 0.62, cz0 - 0.1, '#e8c030');
      b.box(-w + 0.25, y1 + 0.1, -l - 0.05, -0.04, by - 0.12, -l + 0.02, '#3a443a'); b.box(0.04, y1 + 0.1, -l - 0.05, w - 0.25, by - 0.12, -l + 0.02, '#3a443a');
    }
    // wheels
    const wr = 0.34, wz = l * 0.68;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w + 0.02) - (sx > 0 ? 0.26 : 0), 0, sz * wz - wr, sx * (w + 0.02) + (sx < 0 ? 0.26 : 0), wr * 2, sz * wz + wr, '#121212');
    // lights
    b.box(-w + 0.12, y1 - 0.24, l + 0.001, -w + 0.45, y1 - 0.08, l + 0.03, '#f4f0c8'); b.box(w - 0.45, y1 - 0.24, l + 0.001, w - 0.12, y1 - 0.08, l + 0.03, '#f4f0c8');
    b.box(-w + 0.12, y1 - 0.22, -l - 0.03, -w + 0.4, y1 - 0.1, -l - 0.001, '#a81818'); b.box(w - 0.4, y1 - 0.22, -l - 0.03, w - 0.12, y1 - 0.1, -l - 0.001, '#a81818');
    geo = carGeoCache[key] = b.geo();
  }
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(geo, VC); mesh.userData.shared = true; mesh.geometry.userData = { shared: true }; root.add(mesh);
  const shadow = blobShadow(C.len * 1.15); shadow.scale.set(C.wid * 1.5, 1, C.len * 1.2); root.add(shadow);
  // driver head
  const C2 = C, y1 = 0.32 + C2.bodyH;
  const head = new THREE.Mesh(headGeo(), VC); head.userData.shared = true;
  head.position.set(0.35, y1 + 0.02, C2.len / 2 * C2.cabOff + 0.1); root.add(head); head.visible = false;
  let bar = null;
  if (type === 'cruiser' || type === 'unmarked') {
    bar = { red: new THREE.MeshBasicMaterial({ color: 0x400000 }), blue: new THREE.MeshBasicMaterial({ color: 0x000040 }) };
    const geoL = new THREE.BoxGeometry(0.5, 0.14, 0.26);
    const r = new THREE.Mesh(geoL, bar.red), bl = new THREE.Mesh(geoL, bar.blue);
    const yy = y1 + C.cabH + 0.09;
    if (type === 'cruiser') { r.position.set(-0.3, yy, C.len / 2 * C.cabOff); bl.position.set(0.3, yy, C.len / 2 * C.cabOff); }
    else { r.position.set(-0.45, y1 + C.cabH - 0.12, C.len / 2 * C.cabOff + C.len * C.cabL / 2 - 0.15); bl.position.set(0.45, r.position.y, r.position.z); r.scale.set(0.5, 0.7, 0.5); bl.scale.set(0.5, 0.7, 0.5); }
    root.add(r, bl);
    bar.geo = geoL;
  }
  // headlight glow (night)
  const hl = new THREE.Mesh(hlGeo(), hlMat()); hl.position.set(0, 0.04, C.len / 2 + 6.6); hl.visible = false; hl.userData.shared = true; root.add(hl);
  return { root, mesh, shadow, head, bar, hl };
}
let _hg = null, _hlg = null, _hlm = null;
function headGeo() { if (!_hg) { const b = new MB(); b.box(-0.13, 0, -0.13, 0.13, 0.28, 0.13, '#b07a50'); b.box(-0.14, 0.2, -0.14, 0.14, 0.3, 0.14, '#1a1410'); _hg = b.geo(); } return _hg; }
function hlGeo() { if (!_hlg) { _hlg = new THREE.PlaneGeometry(7, 13); _hlg.rotateX(-Math.PI / 2); } return _hlg; }
// headlight cone: canvas top = at the car (narrow + bright), widening and fading out ahead
function hlMat() { if (!_hlm) { const t = tex(32, 64, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,240,190,.7)'); r.addColorStop(0.55, 'rgba(255,240,190,.32)'); r.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(w * 0.36, 0); g.lineTo(w * 0.64, 0); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }, false); _hlm = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); } return _hlm; }
export function burnCar(car) {
  // swap to a charred version
  const geo = car.m.mesh.geometry.clone();
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) { const v = (c.getX(i) + c.getY(i) + c.getZ(i)) / 3 * 0.25; c.setXYZ(i, v + 0.03, v + 0.02, v + 0.02); }
  c.needsUpdate = true; car.m.mesh.geometry = geo; car.m.mesh.userData.shared = false;
}

// ---------------------------------------------------------------- markers: yellow beam + ring + floating arrow
const beamGeo = new THREE.CylinderGeometry(1.4, 1.4, 6, 12, 1, true);
const ringGeo = new THREE.RingGeometry(1.1, 1.6, 20); ringGeo.rotateX(-Math.PI / 2);
const arrowGeo = (() => { const g = new THREE.ConeGeometry(0.55, 1.1, 4); g.rotateX(Math.PI); return g; })();
export function makeMarker(color = 0xffd23a) {
  const g = new THREE.Group();
  const bm = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(beamGeo, bm); beam.position.y = 3; g.add(beam);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, fog: false })); ring.position.y = 0.05; g.add(ring);
  const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color, fog: false })); arrow.position.y = 7.5; g.add(arrow);
  g.userData = { beam, ring, arrow };
  return g;
}
export function animMarker(g, t) { const u = g.userData; u.arrow.position.y = 7.2 + Math.sin(t * 3) * 0.4; u.arrow.rotation.y = t * 2; u.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.08); }

// ---------------------------------------------------------------- particles (blood, sparks, smoke, fire, debris) — one instanced mesh
const PMAX = 600;
export const FX = { mesh: null, list: [], dummy: new THREE.Object3D(), col: new THREE.Color(), tracers: [], decals: [], flashes: [] };
export function initFX() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: false });
  FX.mesh = new THREE.InstancedMesh(geo, mat, PMAX); FX.mesh.frustumCulled = false; FX.mesh.count = 0;
  FX.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 3), 3);
  R.scene.add(FX.mesh);
  // tracer lines
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(64 * 6), 3));
  FX.tracerGeo = tg; FX.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffe8a0, transparent: true, opacity: 0.85, fog: false })); FX.tracerLines.frustumCulled = false; R.scene.add(FX.tracerLines);
  // muzzle flash sprite pool
  const fm = new THREE.SpriteMaterial({ color: 0xffd860, fog: false });
  for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(fm); s.visible = false; s.scale.set(0.6, 0.6, 1); R.scene.add(s); FX.flashes.push({ s, t: 0 }); }
}
// kind: blood | spark | smoke | fire | debris | glass | cash
export function burst(x, y, z, kind, n, power = 1, colOverride) {
  for (let i = 0; i < n; i++) {
    if (FX.list.length >= PMAX) FX.list.shift();
    const a = Math.random() * Math.PI * 2, up = kind === 'smoke' || kind === 'fire' ? rand(1, 2.5) : rand(1, 4) * power, sp = rand(0.5, 3) * power;
    const p = { x, y, z, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp, life: 0, max: rand(0.5, 1.1), size: rand(0.06, 0.14), kind, g: 9.8 };
    if (kind === 'blood') { p.col = colOverride || pick(['#8a0010', '#b00018', '#6e0010', '#d4001e']); }
    else if (kind === 'spark') { p.col = pick(['#ffe080', '#ffb040', '#ffffff']); p.max = rand(0.15, 0.35); p.size = 0.05; }
    else if (kind === 'smoke') { p.col = pick(['#3a3a3a', '#555555', '#2a2a2a']); p.g = -0.6; p.max = rand(1.2, 2.2); p.size = rand(0.4, 0.8); p.vx *= 0.3; p.vz *= 0.3; }
    else if (kind === 'fire') { p.col = pick(['#ff6a10', '#ffb020', '#ff3a00', '#ffe060']); p.g = -2; p.max = rand(0.4, 0.8); p.size = rand(0.3, 0.6); p.vx *= 0.4; p.vz *= 0.4; }
    else if (kind === 'debris') { p.col = colOverride || pick(['#2a2a2a', '#4a4a4a', '#6a6a6a']); p.size = rand(0.12, 0.3); }
    else if (kind === 'glass') { p.col = pick(['#a8c8e0', '#d8e8f0']); p.size = 0.06; }
    else if (kind === 'cash') { p.col = '#4aa84a'; p.size = 0.1; }
    FX.list.push(p);
  }
}
export function tracer(x0, y0, z0, x1, y1, z1) { FX.tracers.push({ a: [x0, y0, z0], b: [x1, y1, z1], t: 0.06 }); if (FX.tracers.length > 64) FX.tracers.shift(); }
export function flash(x, y, z) { const f = FX.flashes.find(f => f.t <= 0) || FX.flashes[0]; f.s.position.set(x, y, z); f.s.visible = true; f.t = 0.05; f.s.material.rotation = Math.random() * 3; }
let decalGeo = null, decalMat = null;
export function bloodPool(x, z, size = 1.4) {
  if (G.gore !== 'max') return;
  if (!decalGeo) { decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.rotateX(-Math.PI / 2); decalMat = new THREE.MeshBasicMaterial({ map: TEX.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); }
  const m = new THREE.Mesh(decalGeo, decalMat); m.position.set(x, 0.035, z); m.rotation.y = Math.random() * 6; m.scale.set(0.2, 1, 0.2); m.userData = { grow: size };
  R.scene.add(m); FX.decals.push(m);
  if (FX.decals.length > 40) { const o = FX.decals.shift(); R.scene.remove(o); }
}
export function clearDecals() { for (const d of FX.decals) R.scene.remove(d); FX.decals.length = 0; FX.list.length = 0; }
export function updateFX(dt) {
  let n = 0; const d = FX.dummy;
  for (let i = FX.list.length - 1; i >= 0; i--) {
    const p = FX.list[i]; p.life += dt;
    if (p.life >= p.max) { FX.list.splice(i, 1); continue; }
    p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.03 && p.g > 0) { p.y = 0.03; p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; }
  }
  for (const p of FX.list) {
    if (n >= PMAX) break;
    const k = p.kind === 'smoke' ? 1 + p.life / p.max * 1.5 : p.kind === 'fire' ? 1 - p.life / p.max * 0.6 : 1;
    d.position.set(p.x, p.y, p.z); d.rotation.set(p.life * 5, p.life * 3, 0); d.scale.setScalar(p.size * k); d.updateMatrix();
    FX.mesh.setMatrixAt(n, d.matrix); FX.col.set(p.col); FX.mesh.setColorAt(n, FX.col); n++;
  }
  FX.mesh.count = n; FX.mesh.instanceMatrix.needsUpdate = true; if (FX.mesh.instanceColor) FX.mesh.instanceColor.needsUpdate = true;
  // tracers
  const pos = FX.tracerGeo.getAttribute('position'); let k = 0;
  for (let i = FX.tracers.length - 1; i >= 0; i--) { const t = FX.tracers[i]; t.t -= dt; if (t.t <= 0) { FX.tracers.splice(i, 1); continue; } }
  for (const t of FX.tracers) { pos.setXYZ(k++, t.a[0], t.a[1], t.a[2]); pos.setXYZ(k++, t.b[0], t.b[1], t.b[2]); }
  FX.tracerGeo.setDrawRange(0, k); pos.needsUpdate = true;
  for (const f of FX.flashes) if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.s.visible = false; }
  for (const m of FX.decals) if (m.userData.grow && m.scale.x < m.userData.grow) { const s = Math.min(m.userData.grow, m.scale.x + dt * 0.8); m.scale.set(s, 1, s); }
}
