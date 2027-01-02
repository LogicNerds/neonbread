// The look: clean blocky shapes, real sun and shadows, a sky that follows the clock, textures drawn in code.
// People and cars are in models.js. How much of it a device gets is the GRAPHICS setting (LEVELS below).
import * as THREE from './three.min.js';
import { G, rand, pick, lsGet, lsSet, isCoarse } from './state.js';
import { makePerson, makeCar, animPerson, setHandsUp, crouch, burnCar, paintCar, carEnv, setCarRenderer, setGun, muzzle, spinWheels } from './models.js';

export { THREE, makePerson, makeCar, animPerson, setHandsUp, crouch, burnCar, paintCar, setGun, muzzle, spinWheels };
export const R = { renderer: null, scene: null, camera: null, canvas: null, RH: 720, lv: null };

// ---------------------------------------------------------------- graphics levels
// lines: how many lines the picture is drawn at (never more than the screen has). shadow: shadow map size (0 = soft dark spots
// instead). ext: how far around you shadows reach. every: redraw the shadows every n frames. fog: where the haze starts and ends
const LEVELS = {
  low: { lines: 480, shadow: 0, ext: 30, every: 1, far: 200, fog: [45, 175] },
  medium: { lines: 720, shadow: 1024, ext: 32, every: 2, far: 270, fog: [55, 240] },
  high: { lines: 1440, shadow: 2048, ext: 46, every: 1, far: 320, fog: [65, 290] },
};
const ORDER = ['low', 'medium', 'high'], GFX_KEY = 'copsrobbers_gfx';
export const GFX = { set: 'auto', lv: 'medium' };   // set = what's picked in the menu, lv = what's running
const startLv = () => isCoarse() ? 'medium' : 'high';
export const gfxLabel = () => GFX.set === 'auto' ? 'AUTO (' + GFX.lv.toUpperCase() + ')' : GFX.set.toUpperCase();
export function cycleGfx(d = 1) {
  const o = ['auto', ...ORDER]; GFX.set = o[(o.indexOf(GFX.set) + d + o.length) % o.length]; lsSet(GFX_KEY, GFX.set);
  T0.n = T0.t = 0; T0.skip = 3; T0.from = null; T0.done = false; applyGfx(GFX.set === 'auto' ? startLv() : GFX.set);
}
export function applyGfx(lv) {
  const L = R.lv = LEVELS[GFX.lv = lv], sh = R.sun.shadow;
  if (L.shadow && sh.mapSize.x !== L.shadow) { sh.mapSize.set(L.shadow, L.shadow); if (sh.map) { sh.map.dispose(); sh.map = null; } }
  R.sun.castShadow = !!L.shadow; R.blobs = !L.shadow; if (shadowMat) shadowMat.visible = R.blobs;
  R.camera.far = L.far; resize(); relight();
}
// AUTO: if the game runs slow for a few seconds, step down. If that didn't make it any smoother (a phone saving battery, say), go back up
const T0 = { t: 0, n: 0, skip: 4, from: null, done: false };
export function tuneGfx(sec) {
  if (GFX.set !== 'auto' || T0.done || sec > 0.5) return;   // over half a second = the tab was asleep
  if (T0.skip > 0) { T0.skip -= sec; return; }
  T0.t += sec; T0.n++; if (T0.t < 4) return;
  const fps = T0.n / T0.t; T0.t = T0.n = 0;
  if (T0.from && fps < T0.from.fps * 1.12) { const back = T0.from.lv; T0.done = true; applyGfx(back); return; }
  T0.from = null; if (fps >= 40) return;
  const i = ORDER.indexOf(GFX.lv); if (i <= 0) return;
  T0.from = { lv: GFX.lv, fps }; T0.skip = 1.5; applyGfx(ORDER[i - 1]);
}

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 300);
  R.renderer = renderer; R.scene = scene; R.camera = camera; R.canvas = canvas;
  scene.fog = new THREE.Fog(0xe4dccb, 60, 260);
  scene.background = new THREE.Color(0xe4dccb);
  R.hemi = new THREE.HemisphereLight(0xbcd8ff, 0x8a7458, 1.25);
  R.sun = new THREE.DirectionalLight(0xffe2b4, 3.4);
  R.sun.shadow.bias = -0.0006; R.sun.shadow.normalBias = 0.04; R.sun.shadow.camera.near = 1; R.sun.shadow.camera.far = 300;
  scene.add(R.hemi, R.sun, R.sun.target);
  // your car's headlights at night: one real spotlight that lights the road, buildings and people ahead
  R.head = new THREE.SpotLight(0xfff2d0, 0, 46, 0.62, 0.55, 0.6);
  R.head.visible = false; scene.add(R.head, R.head.target);
  setCarRenderer(renderer);
  R.sky = makeSky(); scene.add(R.sky);
  const s = lsGet(GFX_KEY); GFX.set = s === 'auto' || ORDER.includes(s) ? s : 'auto';
  applyGfx(GFX.set === 'auto' ? startLv() : GFX.set);
}
// the picture is drawn at the screen's own sharpness, up to what the graphics level allows
export function resize() {
  const w = window.innerWidth, h = window.innerHeight, short = Math.min(w, h), k = Math.min(window.devicePixelRatio || 1, R.lv.lines / short);
  R.RH = Math.round(h * k); R.renderer.setSize(Math.round(w * k), R.RH, false);
  R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- the sky: a color fade, drifting clouds, a sun, stars, mountains far off
function skyTex() {   // red = clouds, green = stars. Repeats without a seam
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), oct = [4, 8, 16, 32, 64].map(n => ({ n, v: Array.from({ length: n * n }, () => Math.random()) }));
  const sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 0.5;
    for (const { n, v } of oct) { const fx = x / N * n, fy = y / N * n, ix = Math.floor(fx), iy = Math.floor(fy), u = sm(fx - ix), w = sm(fy - iy), x1 = (ix + 1) % n, y1 = (iy + 1) % n; s += a * ((v[iy * n + ix] * (1 - u) + v[iy * n + x1] * u) * (1 - w) + (v[y1 * n + ix] * (1 - u) + v[y1 * n + x1] * u) * w); a *= 0.5; }
    const i = (y * N + x) * 4; im.data[i] = s * 255; im.data[i + 1] = Math.random() < 0.0013 ? rand(90, 255) : 0; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function makeSky() {
  const grp = new THREE.Group(), col = () => ({ value: new THREE.Color() });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
    uniforms: { top: col(), mid: col(), hor: col(), sunC: col(), cloudC: col(), sunD: { value: new THREE.Vector3(0, 1, 0) }, cloudK: { value: 0.6 }, starK: { value: 0 }, drift: { value: 0 }, map: { value: skyTex() } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 top, mid, hor, sunC, cloudC, sunD; uniform float cloudK, starK, drift; uniform sampler2D map;
      void main() {
        vec3 d = normalize(vD); float y = max(d.y, 0.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.2, y)); c = mix(c, top, smoothstep(0.12, 0.75, y));
        float s = max(dot(d, sunD), 0.0); c += sunC * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.16);
        if (starK > 0.0) c += texture2D(map, d.xz / (y + 0.6) * 2.3).g * starK * smoothstep(0.03, 0.25, y);
        vec2 q = d.xz / (y + 0.16) * 0.16 + vec2(drift, drift * 0.4); float n = texture2D(map, q).r;
        c = mix(c, cloudC, smoothstep(0.52, 0.72, n) * smoothstep(0.04, 0.22, y) * cloudK);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), mat); dome.renderOrder = -20; dome.frustumCulled = false; grp.add(dome);
  // the mountains around the valley: two hazy ridges
  grp.userData = { mat, hills: [] };
  for (const [r, lo, hi, seed] of [[95, 3.5, 10, 2.1], [90, 1.5, 5, 7.7]]) {
    const K = 96, p = [], idx = [], ht = k => { const a = k / K * Math.PI * 2; return lo + (hi - lo) * Math.pow(0.5 + 0.28 * Math.sin(a * 3 + seed) + 0.15 * Math.sin(a * 7 + seed * 2) + 0.07 * Math.sin(a * 17 + seed * 3), 1.3) + ((k * 7919) % 13) / 13 * (hi - lo) * 0.14; };
    for (let k = 0; k < K; k++) { const a = k / K * Math.PI * 2; p.push(Math.cos(a) * r, -3, Math.sin(a) * r, Math.cos(a) * r, ht(k), Math.sin(a) * r); const n = (k + 1) % K; idx.push(k * 2, k * 2 + 1, n * 2, n * 2, k * 2 + 1, n * 2 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, toneMapped: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = -19; m.frustumCulled = false; grp.add(m); grp.userData.hills.push(m.material);
  }
  return grp;
}

// ---------------------------------------------------------------- time of day
// light for the time of day. k: 0 = night, 1 = full day; warm: 0..1 how much dawn / dusk orange to add
const cA = new THREE.Color(), cB = new THREE.Color(), cW = new THREE.Color();
const mix = (a, b, k, w, wc) => cA.setHex(a).lerp(cB.setHex(b), k).lerp(cW.setHex(wc), w);
let lastK = 1, lastW = 0;
const relight = () => { if (G.inside) setInside(true, R.dimRoom); else setDaylight(lastK, lastW); };
export function setDaylight(k, warm = 0) {
  if (R.camera.far !== R.lv.far) { R.camera.far = R.lv.far; R.camera.updateProjectionMatrix(); }
  lastK = k; lastW = warm; G.dayK = k; G.night = k < 0.35; R.indoors = false;
  const S = R.sky.userData, U = S.mat.uniforms, [f0, f1] = R.lv.fog;
  const f = mix(0x141b30, 0xe4dccb, k, warm * 0.75, 0xe89a62);
  R.scene.fog.color.copy(f); R.scene.background.copy(f); U.hor.value.copy(f);
  S.hills[0].color.copy(f).lerp(cB.setHex(0x5c7494).multiplyScalar(0.06 + 0.94 * k), 0.5); S.hills[1].color.copy(f).lerp(cB.setHex(0x74705c).multiplyScalar(0.05 + 0.95 * k), 0.55);
  U.mid.value.copy(mix(0x0e1630, 0x8fc0e8, k, warm * 0.6, 0xe07a68)); U.top.value.copy(mix(0x060a1a, 0x3a7cc6, k, warm * 0.45, 0x4a3f86));
  U.sunC.value.copy(mix(0x000000, 0xfff0d0, k, warm * 0.7, 0xff9a4a)); U.cloudC.value.copy(mix(0x1c2440, 0xffffff, k, warm * 0.7, 0xf0a080));
  U.cloudK.value = 0.35 + 0.3 * k; U.starK.value = Math.max(0, 1 - k * 2.5);
  R.scene.fog.near = f0 * (0.7 + 0.3 * k); R.scene.fog.far = f1 * (0.8 + 0.2 * k);
  R.sky.visible = true;
  // night: dark blue, but readable
  R.hemi.intensity = 2.3 - 0.45 * k; R.hemi.color.copy(mix(0x7088d0, 0xbcd8ff, k, warm * 0.4, 0xe0a8a0)); R.hemi.groundColor.copy(mix(0x3a3c58, 0x8a7458, k, 0, 0));
  // the sun fades out as it sets, then the moon takes over from another side
  const sun = Math.max(0, (k - 0.25) / 0.75), moon = Math.max(0, (0.25 - k) / 0.25); R.moon = sun <= 0;
  R.sun.intensity = sun > 0 ? 3.25 * Math.sqrt(sun) : 1.1 * moon; if (sun > 0) R.sun.color.copy(mix(0xffe2b4, 0xffe2b4, 1, warm * 0.65, 0xff8a4a)); else R.sun.color.setHex(0x9ab4f0);
  const lit = Math.max(0, Math.min(1, (0.6 - k) / 0.35));   // windows + street lamps come on as it gets dark
  for (const m of MAT.glow) m.emissiveIntensity = lit;
  for (const m of MAT.pools) m.visible = lit > 0.5;
  for (const m of MAT.lamps) m.color.setHex(lit > 0.5 ? 0xfff0b0 : 0x8a8a80);
  carEnv(0.12 + 0.98 * k);
}
// where the light comes from, and the patch of city that gets shadows (around where you're looking). Runs right before every frame
const sD = new THREE.Vector3(), sR = new THREE.Vector3(), sU = new THREE.Vector3(), sF = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let frame = 0;
export function updateLight(dt) {
  const cam = R.camera, L = R.lv, title = G.mode === 'title' || G.mode === 'boot';
  R.sky.position.copy(cam.position); R.sky.userData.mat.uniforms.drift.value += dt * 0.0006;
  if (R.indoors) sD.set(0.22, 1, 0.3); else if (R.moon) sD.set(-0.45, 1, 0.5);
  else {   // up in the east at 5, south at noon, down in the west at 20. Moves in small steps so the shadow edges don't crawl
    const h = G.save && G.save.clock != null ? G.save.clock : 15, t = Math.max(0, Math.min(1, (h - 5) / 15)), a = Math.round(t * 180 / 0.4) * 0.4 * Math.PI / 180;
    sD.set(Math.cos(a), 0.34 + 1.05 * Math.sin(a), 0.3 + 0.5 * Math.sin(a));
  }
  sD.normalize(); R.sky.userData.mat.uniforms.sunD.value.copy(sD);
  if (L.shadow && frame++ % L.every) return;
  const ext = title ? 110 : R.indoors ? 15 : L.ext, C = R.sun.shadow.camera;
  if (C.right !== ext) { C.left = C.bottom = -ext; C.right = C.top = ext; C.updateProjectionMatrix(); }
  cam.getWorldDirection(sF); sF.y = 0; sF.normalize().multiplyScalar(title ? 70 : ext * 0.62); sF.x += cam.position.x; sF.z += cam.position.z; sF.y = 0;
  // line it up with the shadow map's own dots, so shadows don't shimmer when the camera moves
  sR.crossVectors(UP, sD).normalize(); sU.crossVectors(sD, sR); const q = 2 * ext / (L.shadow || 1024), a = sF.dot(sR), b = sF.dot(sU);
  sF.addScaledVector(sR, Math.round(a / q) * q - a).addScaledVector(sU, Math.round(b / q) * q - b);
  R.sun.target.position.copy(sF); R.sun.position.copy(sF).addScaledVector(sD, 150);
  if (L.shadow) R.renderer.shadowMap.needsUpdate = true;
}
// the day / night value for a clock hour (0-24): dawn 5-7, day 7-18, dusk 18-20, night 20-5
export function dayOf(h) {
  if (h >= 7 && h < 18) return [1, 0];
  if (h >= 5 && h < 7) { const k = (h - 5) / 2; return [k, Math.sin(k * Math.PI)]; }
  if (h >= 18 && h < 20) { const k = 1 - (h - 18) / 2; return [k, Math.sin(k * Math.PI)]; }
  return [0, 0];
}
export function setTimeOfDay(night) { setDaylight(night ? 0 : 1); }   // old callers

// ---------------------------------------------------------------- textures (drawn on canvases)
export function tex(w, h, draw, rep = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
// fine grain: light and dark specks
function grain(g, w, n, a, d = 2) { for (let i = 0; i < n; i++) { const v = Math.random() < 0.5 ? 0 : 255, s = 1 + Math.random() * d; g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (Math.random() * a).toFixed(3) + ')'; g.fillRect(Math.random() * w, Math.random() * w, s, s); } }
// a window with a frame, a sill and the sky in the glass
function pane(g, x, y, w, h, frame = '#e9e2d4', sill = '#cfc5b2') {
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 5, y - 5, w + 12, h + 14); g.fillStyle = frame; g.fillRect(x - 5, y - 6, w + 10, h + 10);
  const k = g.createLinearGradient(x, y, x + w, y + h); k.addColorStop(0, '#9cc4de'); k.addColorStop(0.45, '#4f7690'); k.addColorStop(0.5, '#35566c'); k.addColorStop(1, '#25404f'); g.fillStyle = k; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(x, y + h * 0.55); g.lineTo(x + w * 0.6, y); g.lineTo(x + w * 0.85, y); g.lineTo(x, y + h * 0.8); g.fill();
  g.fillStyle = frame; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.42, w, 4); g.fillStyle = sill; g.fillRect(x - 9, y + h + 4, w + 18, 7);
}
// which windows are lit at night: one picture covers 4 x 4 wall tiles, so a building doesn't repeat itself
function litTex(wins, chance) {
  const t = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (const [x, y, ww, hh] of wins) {
      if (Math.random() >= chance) continue;
      const X = a * 128 + x / 2, Y = b * 128 + y / 2; g.fillStyle = pick(['#e0b060', '#f0c878', '#d8a04c', '#f4d8a0', '#a8c0e0']); g.fillRect(X, Y, ww / 2, hh / 2);
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(X + ww / 4 - 1, Y, 2, hh / 2); g.fillRect(X, Y + hh * 0.21, ww / 2, 2); if (Math.random() < 0.4) { g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(X, Y, ww / 2, hh * 0.2); }
    }
  }); t.repeat.set(0.25, 0.25); return t;
}
export const TEX = {};
export const MAT = { glow: [], lamps: [], pools: [] };
export function buildTextures() {
  // walls: one tile = 1 floor x 1 bay (about 4 world units square)
  const wT = [[26, 62, 84, 118], [152, 62, 84, 118]], wS = [[76, 62, 104, 112]], wB = [[80, 62, 98, 116]], wG = [[6, 6, 122, 122], [134, 6, 122, 122], [6, 134, 122, 122], [134, 134, 122, 122]];
  TEX.tower = tex(256, 256, (g, w) => { g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, w, w); grain(g, w, 2500, 0.06, 3); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, w, 5); for (const q of wT) pane(g, ...q); });
  TEX.stucco = tex(256, 256, (g, w) => { g.fillStyle = '#e2d0b0'; g.fillRect(0, 0, w, w); grain(g, w, 5000, 0.05, 3); pane(g, ...wS[0]); g.fillStyle = 'rgba(90,60,30,.10)'; g.fillRect(0, w - 28, w, 28); });
  TEX.brick = tex(256, 256, (g, w) => {
    g.fillStyle = '#8d7d72'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { g.fillStyle = 'hsl(' + rand(10, 18) + ',' + rand(38, 50) + '%,' + rand(36, 48) + '%)'; const X = x * 32 + (y % 2 ? 16 : 0) + 1.5; g.fillRect(X, y * 16 + 1.5, 29, 13); if (X + 29 > w) g.fillRect(X - w, y * 16 + 1.5, 29, 13); }
    pane(g, ...wB[0]);
  });
  TEX.glass = tex(256, 256, (g, w) => { const k = g.createLinearGradient(0, 0, w, w); k.addColorStop(0, '#8ab6d2'); k.addColorStop(1, '#3d6682'); g.fillStyle = k; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(0, 150); g.lineTo(150, 0); g.lineTo(200, 0); g.lineTo(0, 200); g.fill(); g.fillStyle = '#d5dbe0'; for (const p of [0, 128]) { g.fillRect(p, 0, 6, w); g.fillRect(0, p, w, 6); } });
  TEX.towerE = litTex(wT, 0.3); TEX.stuccoE = litTex(wS, 0.45); TEX.brickE = litTex(wB, 0.45); TEX.glassE = litTex(wG, 0.2);
  TEX.wall = tex(256, 256, (g, w) => { g.fillStyle = '#f2ece0'; g.fillRect(0, 0, w, w); grain(g, w, 5000, 0.035, 3); });   // indoors: plain plaster
  TEX.concrete = tex(256, 256, (g, w) => { g.fillStyle = '#bdb7ab'; g.fillRect(0, 0, w, w); grain(g, w, 6000, 0.08, 3); });
  TEX.roof = tex(128, 128, (g, w) => { g.fillStyle = '#8a867e'; g.fillRect(0, 0, w, w); grain(g, w, 2500, 0.1); });
  TEX.asphalt = tex(256, 256, (g, w) => {
    g.fillStyle = '#55565b'; g.fillRect(0, 0, w, w); grain(g, w, 14000, 0.1);
    g.strokeStyle = 'rgba(20,20,22,.3)'; g.lineWidth = 1.5; for (let i = 0; i < 2; i++) { g.beginPath(); let x = rand(60, 196), y = rand(20, 60); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rand(-22, 22); y += rand(8, 26); g.lineTo(x, y); } g.stroke(); }
  });
  TEX.sidewalk = tex(256, 256, (g, w) => { g.fillStyle = '#cbc4b6'; g.fillRect(0, 0, w, w); grain(g, w, 7000, 0.07); g.fillStyle = 'rgba(70,62,50,.5)'; for (const p of [0, 128]) { g.fillRect(p, 0, 3, w); g.fillRect(0, p, w, 3); } });
  TEX.grass = tex(256, 256, (g, w) => { g.fillStyle = '#7f9a4a'; g.fillRect(0, 0, w, w); for (let i = 0; i < 9000; i++) { g.fillStyle = 'hsla(' + rand(72, 100) + ',36%,' + rand(30, 54) + '%,.55)'; g.fillRect(Math.random() * w, Math.random() * w, 1.3, 4); } });
  TEX.dirt = tex(256, 256, (g, w) => { g.fillStyle = '#b39a74'; g.fillRect(0, 0, w, w); grain(g, w, 7000, 0.1, 3); });
  TEX.shadow = tex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 30); r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  TEX.blood = tex(64, 64, (g) => { g.scale(2, 2); g.fillStyle = '#6e0010'; g.beginPath(); for (let i = 0; i < 9; i++) { g.moveTo(16, 16); g.arc(16 + rand(-6, 6), 16 + rand(-6, 6), rand(3, 8), 0, 7); } g.fill(); }, false);
}
// interiors: bright, no city fog
export function setInside(on, dim) {
  if (!on) { const [k, w] = dayOf(G.save ? G.save.clock || 8 : 8); setDaylight(k, w); return; }
  R.indoors = true; R.dimRoom = dim; if (R.camera.far !== 110) { R.camera.far = 110; R.camera.updateProjectionMatrix(); } R.sky.visible = false;   // (other rooms sit not far off, so don't draw that far)
  R.scene.fog.color.setHex(0x14120e); R.scene.background.setHex(0x14120e);
  R.scene.fog.near = 30; R.scene.fog.far = 90;
  R.hemi.intensity = dim ? 2 : 2.6; R.hemi.color.setHex(0xfff6e8); R.hemi.groundColor.setHex(0xd0c4b0); R.sun.intensity = dim ? 1.3 : 1.7; R.sun.color.setHex(0xfff4e2);
  carEnv(dim ? 0.3 : 0.6);
}
export function tileTex() {
  if (!TEX.tile) TEX.tile = tex(256, 256, (g, w) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#c8c4b8' : '#e8e4d8'; g.fillRect(x * 128, y * 128, 128, 128); } grain(g, w, 2500, 0.05); g.fillStyle = 'rgba(60,54,44,.3)'; for (const p of [0, 128]) { g.fillRect(p, 0, 2, w); g.fillRect(0, p, w, 2); } });
  return TEX.tile;
}
// sign boards drawn on demand
// hi = a board for long names, shaped w:h like the sign it goes on
export function signTex(text, bg, fg, hi) {
  if (hi) return tex(512, Math.round(512 / hi), (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.globalAlpha = 0.6; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); g.globalAlpha = 1;
    let q = h * 0.62; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold ' + q + 'px Georgia, serif'; while (g.measureText(text).width > w - 36 && q > 12) { q--; g.font = 'bold ' + q + 'px Georgia, serif'; }
    g.fillText(text, w / 2, h / 2 + 2);
  }, false);
  return tex(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, h - 10, w, 10); g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 24); g.globalAlpha = 1;
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ls = text.split('\n');   // long names go on two lines
    let s = ls.length > 1 ? 54 : 76; g.font = '900 ' + s + 'px Arial, sans-serif'; while (Math.max(...ls.map(t => g.measureText(t).width)) > w - 48 && s > 24) { s -= 2; g.font = '900 ' + s + 'px Arial, sans-serif'; }
    ls.forEach((t, i) => g.fillText(t, w / 2, h / 2 - 2 + (i - (ls.length - 1) / 2) * s * 0.92));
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
  // a box with soft edges (r = how round), smooth-shaded: for anything drawn with VS
  round(x0, y0, z0, x1, y1, z1, r, color) {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color), T = roundTpl(), hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2, cx = x0 + hx, cy = y0 + hy, cz = z0 + hz; r = Math.min(r, hx, hy, hz);
    for (let i = 0; i < T.length; i += 6) { this.p.push(cx + T[i] * (hx - r) + T[i + 3] * r, cy + T[i + 1] * (hy - r) + T[i + 4] * r, cz + T[i + 2] * (hz - r) + T[i + 5] * r); this.n.push(T[i + 3], T[i + 4], T[i + 5]); this.u.push(0, 0); this.c.push(col.r, col.g, col.b); }
  }
  // a faceted ball (bushes, treetops, fruit): d = 0 or 1, how many faces. wob = how lumpy
  ball(x, y, z, rx, ry, rz, color, d = 1, wob = 0) {
    const a = ballTpl(d), base = new THREE.Color(color), off = {}, P = i => { const k = a[i].toFixed(2) + a[i + 1].toFixed(2) + a[i + 2].toFixed(2), w = off[k] = off[k] || 1 + (Math.random() - 0.5) * wob; return [a[i] * w, a[i + 1] * w, a[i + 2] * w]; }, c = new THREE.Color();
    for (let i = 0; i < a.length; i += 9) {
      const q = [P(i), P(i + 3), P(i + 6)], ny = (q[0][1] + q[1][1] + q[2][1]) / 3, n = [0, 1, 2].map(k => (q[0][k] + q[1][k] + q[2][k]) / 3), l = Math.hypot(...n) || 1; c.copy(base).multiplyScalar(0.86 + 0.2 * ny + Math.random() * 0.08);
      for (const v of q) { this.p.push(x + v[0] * rx, y + v[1] * ry, z + v[2] * rz); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.u.push(0, 0); this.c.push(c.r, c.g, c.b); }
    }
  }
  // a tapered post with K sides, can lean (lx, lz = how far the top is off to the side)
  post(x, y0, z, y1, r0, r1, color, K = 6, lx = 0, lz = 0) {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color), p = (r, y, k, t) => [x + lx * t + Math.sin(k / K * Math.PI * 2) * r, y, z + lz * t + Math.cos(k / K * Math.PI * 2) * r];
    for (let k = 0; k < K; k++) { const m = (k + 0.5) / K * Math.PI * 2; this.quad(p(r0, y0, k, 0), p(r0, y0, k + 1, 0), p(r1, y1, k + 1, 1), p(r1, y1, k, 1), [Math.sin(m), 0, Math.cos(m)], [0, 0, 1, 1], c); }
  }
  // the same thing cut into tiles of `size`, so what's behind you isn't drawn
  tiles(size) {
    const out = new Map(), { p, n, u, c } = this;
    for (let i = 0; i < p.length; i += 9) {
      const k = Math.floor((p[i] + p[i + 3] + p[i + 6]) / 3 / size) * 4096 + Math.floor((p[i + 2] + p[i + 5] + p[i + 8]) / 3 / size);
      let m = out.get(k); if (!m) out.set(k, m = new MB());
      for (let q = 0; q < 9; q++) { m.p.push(p[i + q]); m.n.push(n[i + q]); m.c.push(c[i + q]); } const j = i / 3 * 2; for (let q = 0; q < 6; q++) m.u.push(u[j + q]);
    }
    return [...out.values()].map(m => m.geo());
  }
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

// corner sign (x, y, z) + normal (x, y, z) per vertex of a box with one rounded step per edge
let _rt = null;
function roundTpl() {
  if (_rt) return _rt; const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3).toNonIndexed(), a = g.getAttribute('position').array; _rt = [];
  for (let i = 0; i < a.length; i += 3) { const s = [0, 1, 2].map(k => Math.sign(a[i + k])), n = [0, 1, 2].map(k => a[i + k] - s[k] / 6), l = Math.hypot(...n); _rt.push(...s, ...n.map(q => q / l)); }
  g.dispose(); return _rt;
}
const _bt = [];
function ballTpl(d) { if (!_bt[d]) { const g = new THREE.IcosahedronGeometry(1, d); _bt[d] = (g.index ? g.toNonIndexed() : g).getAttribute('position').array; } return _bt[d]; }

// ---------------------------------------------------------------- shared materials
export const VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });   // faceted: the city, furniture
export const VS = new THREE.MeshLambertMaterial({ vertexColors: true });                       // smooth: people, car trim
const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);
let shadowMat = null;
export function blobShadow(size) {   // the soft dark spot under people and cars when real shadows are off (GRAPHICS: LOW)
  if (!shadowMat) { shadowMat = new THREE.MeshBasicMaterial({ map: TEX.shadow, transparent: true, depthWrite: false, fog: true }); shadowMat.visible = !!R.blobs; }
  const m = new THREE.Mesh(shadowGeo, shadowMat); m.scale.set(size, 1, size); m.position.y = 0.03; m.renderOrder = 1;
  return m;
}
export const casts = (m, get = true) => { m.castShadow = true; m.receiveShadow = get; return m; };
export function disposeGroup(g) { g.traverse(o => { if (o.geometry && o.geometry !== shadowGeo && !o.userData.shared) o.geometry.dispose(); if (o.skeleton) o.skeleton.dispose(); }); }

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
  const fm = new THREE.SpriteMaterial({ map: tex(64, 64, (g, w) => {   // a burst of fire: a soft glow with spikes, white in the middle
    const c = w / 2, r = g.createRadialGradient(c, c, 0, c, c, c); r.addColorStop(0, 'rgba(255,210,110,.95)'); r.addColorStop(0.3, 'rgba(255,150,40,.5)'); r.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w);
    for (const [k, f] of [[0.92, '#ffb43c'], [0.55, '#fff6d8']]) { g.fillStyle = f; g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, d = c * k * (i % 2 ? 0.3 : 0.62 + (i * 7 % 5) * 0.09); g.lineTo(c + Math.cos(a) * d, c + Math.sin(a) * d); } g.fill(); }
  }, false), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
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
export function flash(x, y, z, size = 0.75) { const f = FX.flashes.find(f => f.t <= 0) || FX.flashes[0]; f.s.position.set(x, y, z); f.s.visible = true; f.s.scale.set(size, size, 1); f.t = 0.05; f.s.material.rotation = Math.random() * 3; }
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
