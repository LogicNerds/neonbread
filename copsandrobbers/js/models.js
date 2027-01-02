// The people and the cars. Nothing here runs until the renderer is up (gfx.js imports this file, and this file imports it back).
import * as THREE from './three.min.js';
import { MB, VS, blobShadow, casts, tex } from './gfx.js';
import { CARS } from './config.js';
import { GUNS, gunGeo } from './guns.js';

// ---------------------------------------------------------------- people
// One mesh per person, hung on joints: legs at the hips, knees, arms at the shoulders, elbows. The joints are what the walk moves.
// PB = a mesh builder that remembers which joint each piece belongs to (everything is given in standing position)
let PB = null;   // made on first use (MB isn't ready while this file loads)
const builder = () => new (PB = PB || class extends MB {
  constructor() { super(); this.j = []; this.cur = 0; }
  on(j) { this.cur = j; return this; }
  geo() {
    const g = super.geo(), n = this.p.length / 3, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { idx[i * 4] = this.j[i]; w[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); return g;
  }
  seal() { while (this.j.length < this.p.length / 3) this.j.push(this.cur); }   // call before switching joints
})();
const joint = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); parent.add(b); return b; };
function rig(root, b, bones) {
  b.seal(); const m = new THREE.SkinnedMesh(b.geo(), VS); casts(m); root.add(m); root.updateMatrixWorld(true);
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9); m.geometry.boundingSphere = m.boundingSphere.clone();
  m.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); return m;
}
// ---- the gun in the hand (shapes are in guns.js). The holder sits in the fist; switching guns only swaps what's inside it
const part = k => { const m = new THREE.Mesh(gunGeo(k), VS); m.userData.shared = true; m.castShadow = true; return m; };
export function setGun(m, key, silencer = false) {
  if (m.gunKey === key && !!m.sil === silencer || !m.elR || !GUNS[key]) return;
  m.gun.clear(); m.gunKey = key; m.pump = m.sil = null; m.gun.add(part(key));
  if (key === 'shotgun') m.gun.add(m.pump = part('pump'));
  if (silencer && GUNS[key].sil) { m.gun.add(m.sil = part('silencer')); m.sil.position.fromArray(GUNS[key].sil); }
}
// where the end of the barrel is right now, in the world
export function muzzle(m, out) {
  const g = GUNS[m.gunKey]; if (!g || !m.gun.visible || !m.elR) return null;
  out.fromArray(m.sil ? g.sil : g.muzzle); if (m.sil) out.z += 0.17;
  m.gun.updateWorldMatrix(true, false); return m.gun.localToWorld(out);
}
// a guard dog, on the same joints as a person (legs = front legs, arms = back legs) so the walk works
function makeDog(L) {
  const root = new THREE.Group(), body = joint(root, 0, 0, 0), c = L.coat || '#3a2a1e', c2 = L.coat2 || '#8a6a44', b = builder();
  const head = joint(body, 0, 0.7, 0.36), legL = joint(body, -0.1, 0.45, 0.26), legR = joint(body, 0.1, 0.45, 0.26), armL = joint(body, -0.1, 0.45, -0.32), armR = joint(body, 0.1, 0.45, -0.32);
  b.on(0); b.round(-0.16, 0.42, -0.44, 0.16, 0.74, 0.38, 0.1, c); b.round(-0.12, 0.4, -0.1, 0.12, 0.5, 0.3, 0.05, c2); b.round(-0.035, 0.62, -0.68, 0.035, 0.69, -0.38, 0.03, c); b.round(-0.1, 0.6, 0.24, 0.1, 0.84, 0.46, 0.07, c); b.seal();
  b.on(1); b.round(-0.13, 0.66, 0.3, 0.13, 0.93, 0.57, 0.08, c); b.round(-0.07, 0.68, 0.52, 0.07, 0.81, 0.75, 0.04, c2); b.round(-0.03, 0.76, 0.73, 0.03, 0.81, 0.77, 0.02, '#111');
  for (const s of [-1, 1]) { b.round(s * 0.09 - 0.035, 0.9, 0.34, s * 0.09 + 0.035, 1.05, 0.4, 0.02, c); b.round(s * 0.065 - 0.022, 0.81, 0.55, s * 0.065 + 0.022, 0.855, 0.58, 0.015, '#e8c030'); } b.seal();
  [[legL, -0.1, 0.26], [legR, 0.1, 0.26], [armL, -0.1, -0.32], [armR, 0.1, -0.32]].forEach(([, x, z], i) => { b.on(2 + i); b.round(x - 0.055, 0.02, z - 0.055, x + 0.055, 0.52, z + 0.055, 0.04, c); b.round(x - 0.06, 0, z - 0.05, x + 0.06, 0.08, z + 0.1, 0.03, c2); b.seal(); });
  rig(root, b, [body, head, legL, legR, armL, armR]);
  const gun = new THREE.Group(); gun.visible = false; const shadow = blobShadow(0.7); root.add(shadow);
  return { root, body, head, legL, legR, armL, armR, kneeL: null, kneeR: null, elL: null, elR: null, holdL: armL, holdR: armR, gun, shadow, look: L };
}
// look: { gender, skin, hair, hairCol, shirt, pants, top, hat, face, neck, shoes, cop, rival, gang }
export function makePerson(look) {
  if (look && look.dog) return makeDog(look);
  const L = Object.assign({ gender: 'm', skin: '#c68a5e', hair: 'short', hairCol: '#1a1410', shirt: '#7a1e1e', pants: '#2a3048', shoes: null, top: null, hat: null, face: null, neck: null }, look);
  const f = L.gender === 'f', uni = L.cop || L.rival, sw = f ? 0.21 : 0.25, ax = sw + 0.075;   // sw = half shoulder width, ax = where the arms hang
  const shoes = L.shoes || (uni || L.top === 'leather' ? '#1e1c1c' : '#ece9e2'), coat = L.top === 'leather' ? '#241f1c' : L.shirt, long = !!(L.top || uni), dark = c => new THREE.Color(c).multiplyScalar(0.72);
  const root = new THREE.Group(), body = joint(root, 0, 0, 0), head = joint(body, 0, 1.56, 0);   // the body tilts for death / knockdown
  const legL = joint(body, 0.11, 0.92, 0), legR = joint(body, -0.11, 0.92, 0), kneeL = joint(legL, 0, -0.43, 0), kneeR = joint(legR, 0, -0.43, 0);
  const armL = joint(body, ax, 1.45, 0), armR = joint(body, -ax, 1.45, 0), elL = joint(armL, 0, -0.27, 0), elR = joint(armR, 0, -0.27, 0);
  const b = builder();
  // ---- torso
  b.on(0);
  if (f) { b.round(-sw, 1.18, -0.135, sw, 1.5, 0.15, 0.09, coat); b.round(-0.17, 0.96, -0.12, 0.17, 1.3, 0.125, 0.08, coat); b.round(-0.2, 0.82, -0.14, 0.2, 1.02, 0.14, 0.08, L.pants); }
  else { b.round(-sw, 0.96, -0.145, sw, 1.5, 0.15, 0.09, coat); b.round(-sw + 0.02, 0.82, -0.135, sw - 0.02, 1.0, 0.14, 0.07, L.pants); }
  b.round(-0.07, 1.44, -0.065, 0.07, 1.62, 0.06, 0.05, L.skin);
  if (!long) b.round(-0.1, 1.46, -0.095, 0.1, 1.51, 0.1, 0.03, dark(L.shirt));   // collar
  if (L.top === 'leather') { b.round(-0.06, 1.02, 0.13, 0.06, 1.49, 0.158, 0.012, L.shirt); for (const s of [-1, 1]) b.round(s * 0.1 - 0.04, 1.34, 0.12, s * 0.1 + 0.04, 1.5, 0.17, 0.02, '#35302c'); }
  if (L.top === 'track') { for (const s of [-1, 1]) b.round(s * (sw - 0.03) - 0.02, 1.0, 0.135, s * (sw - 0.03) + 0.02, 1.46, 0.16, 0.01, '#f0f0f0'); b.box(-0.008, 0.98, 0.15, 0.008, 1.48, 0.158, '#e8e8e8'); }
  if (L.top === 'hoodie') { b.round(-0.17, 1.36, -0.22, 0.17, 1.57, -0.07, 0.07, coat); b.round(-0.13, 1.02, 0.13, 0.13, 1.18, 0.168, 0.03, dark(coat)); for (const s of [-1, 1]) b.box(s * 0.05 - 0.006, 1.3, 0.15, s * 0.05 + 0.006, 1.46, 0.16, '#eeeeee'); }
  if (L.neck === 'chain') { for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.round(s * (0.1 - i * 0.02) - 0.014, 1.45 - i * 0.032, 0.145, s * (0.1 - i * 0.02) + 0.014, 1.48 - i * 0.032, 0.17, 0.01, '#f0c838'); b.round(-0.03, 1.27, 0.145, 0.03, 1.33, 0.175, 0.015, '#f0c838'); }
  if (uni) { b.round(-0.17, 1.3, 0.14, -0.08, 1.4, 0.168, 0.02, '#f0c838'); b.round(-sw + 0.005, 0.92, -0.15, sw - 0.005, 1.0, 0.155, 0.03, '#1a1a1a'); b.round(-0.035, 0.93, 0.15, 0.035, 0.99, 0.168, 0.01, '#c8c8c8'); }   // badge + belt
  if (L.cop) { b.round(-sw - 0.05, 0.8, -0.08, -sw + 0.03, 1.0, 0.08, 0.03, '#141416'); b.round(0.07, 1.34, 0.13, 0.16, 1.41, 0.165, 0.01, '#e8e8e8'); }
  if (L.rival) { b.round(-0.035, 1.08, 0.14, 0.035, 1.46, 0.172, 0.012, '#6a1e1e'); }
  if (L.gang) b.round(-sw - 0.004, 1.18, -0.152, sw + 0.004, 1.27, 0.157, 0.03, L.gang);
  b.seal();
  // ---- head
  b.on(1); const Y = 1.58, H = (x0, y0, z0, x1, y1, z1, r, c) => b.round(x0, Y + y0, z0, x1, Y + y1, z1, r, c), hc = L.hairCol;
  H(-0.15, 0, -0.15, 0.15, 0.32, 0.15, 0.075, L.skin);
  for (const s of [-1, 1]) {
    H(s * 0.155 - 0.022, 0.1, -0.035, s * 0.155 + 0.022, 0.19, 0.035, 0.02, L.skin);   // ears
    H(s * 0.063 - 0.032, 0.145, 0.136, s * 0.063 + 0.032, 0.195, 0.156, 0.012, '#f6f4f0'); H(s * 0.06 - 0.016, 0.148, 0.145, s * 0.06 + 0.016, 0.192, 0.161, 0.01, '#1a1412');
    H(s * 0.065 - 0.038, 0.212, 0.14, s * 0.065 + 0.038, f ? 0.224 : 0.232, 0.162, 0.006, L.hair === 'none' ? '#2a1e16' : hc);   // brows
  }
  H(-0.022, 0.1, 0.13, 0.022, 0.155, 0.18, 0.018, L.skin); H(-0.045, 0.055, 0.14, 0.045, f ? 0.08 : 0.072, 0.157, 0.008, f ? '#b04a4a' : '#7a3a30');
  if (!L.hat || L.hat === 'none') {
    if (L.hair === 'short') { H(-0.162, 0.235, -0.162, 0.162, 0.365, 0.16, 0.06, hc); H(-0.16, 0.1, -0.165, 0.16, 0.3, -0.07, 0.05, hc); for (const s of [-1, 1]) H(s * 0.15 - 0.014, 0.17, -0.08, s * 0.15 + 0.014, 0.28, 0.07, 0.012, hc); }
    if (L.hair === 'buzz') { H(-0.156, 0.22, -0.156, 0.156, 0.335, 0.152, 0.065, hc); H(-0.155, 0.13, -0.157, 0.155, 0.28, -0.05, 0.05, hc); }
    if (L.hair === 'long') { H(-0.17, 0.225, -0.17, 0.17, 0.37, 0.165, 0.065, hc); H(-0.172, -0.2, -0.18, 0.172, 0.3, -0.06, 0.06, hc); for (const s of [-1, 1]) H(s * 0.155 - 0.022, -0.1, -0.1, s * 0.155 + 0.022, 0.28, 0.09, 0.02, hc); }
    if (L.hair === 'bun') { H(-0.163, 0.23, -0.163, 0.163, 0.355, 0.16, 0.06, hc); H(-0.16, 0.1, -0.165, 0.16, 0.3, -0.07, 0.05, hc); H(-0.085, 0.31, -0.19, 0.085, 0.47, -0.03, 0.075, hc); }
  } else if (L.hair === 'long') H(-0.165, -0.2, -0.175, 0.165, 0.26, -0.07, 0.05, hc); else if (L.hair !== 'none') H(-0.156, 0.1, -0.16, 0.156, 0.26, -0.06, 0.04, hc);
  if (L.hat === 'cap') { const c = L.capCol || '#1e3a6a'; H(-0.168, 0.235, -0.168, 0.168, 0.385, 0.162, 0.08, c); H(-0.13, 0.235, 0.1, 0.13, 0.262, 0.31, 0.012, dark(c)); }
  if (L.hat === 'beanie') { const c = L.capCol || '#2a2a2e'; H(-0.17, 0.24, -0.17, 0.17, 0.41, 0.168, 0.085, c); H(-0.176, 0.215, -0.176, 0.176, 0.285, 0.174, 0.03, dark(c)); }
  if (L.hat === 'police') { H(-0.165, 0.235, -0.165, 0.165, 0.31, 0.165, 0.04, '#141c30'); H(-0.19, 0.29, -0.19, 0.19, 0.38, 0.19, 0.04, '#22345c'); H(-0.13, 0.232, 0.12, 0.13, 0.256, 0.26, 0.01, '#0c0c0e'); H(-0.03, 0.27, 0.16, 0.03, 0.35, 0.2, 0.012, '#f0c838'); }
  if (L.face === 'shades') { for (const s of [-1, 1]) H(s * 0.066 - 0.055, 0.135, 0.145, s * 0.066 + 0.055, 0.21, 0.172, 0.015, '#0c0c10'); H(-0.15, 0.19, 0.14, 0.15, 0.205, 0.166, 0.006, '#0c0c10'); }
  if (L.gang && !L.hat) H(-0.17, 0.225, -0.17, 0.17, 0.3, 0.168, 0.05, L.gang);   // bandana
  b.seal();
  // ---- legs + arms
  [1, -1].forEach((s, i) => {   // left, then right (they face +z, so their right is -x)
    const x = s * 0.11;
    b.on(2 + i); b.round(x - 0.1, 0.44, -0.105, x + 0.1, 0.95, 0.105, 0.07, L.pants); b.seal();
    b.on(4 + i); b.round(x - 0.088, 0.07, -0.095, x + 0.088, 0.54, 0.092, 0.06, L.pants); b.round(x - 0.088, 0, -0.1, x + 0.088, 0.125, 0.18, 0.05, shoes); b.round(x - 0.092, 0, -0.104, x + 0.092, 0.03, 0.184, 0.014, L.shoes || shoes === '#1e1c1c' ? '#111111' : '#ffffff');
    if (L.top === 'track') b.box(x + s * 0.086 - 0.004, 0.14, -0.02, x + s * 0.086 + 0.004, 0.5, 0.02, '#f0f0f0'); b.seal();
    const X = s * ax;
    b.on(6 + i); b.round(X - 0.08, long ? 1.14 : 1.2, -0.085, X + 0.08, 1.49, 0.085, 0.065, coat); if (!long) b.round(X - 0.062, 1.12, -0.066, X + 0.062, 1.3, 0.066, 0.05, L.skin); b.seal();
    b.on(8 + i); b.round(X - (long ? 0.072 : 0.06), 0.93, long ? -0.076 : -0.064, X + (long ? 0.072 : 0.06), 1.24, long ? 0.076 : 0.064, 0.05, long ? coat : L.skin); b.round(X - 0.06, 0.8, -0.066, X + 0.06, 0.95, 0.07, 0.05, L.skin); b.round(X - s * 0.06 - 0.022, 0.84, 0.03, X - s * 0.06 + 0.022, 0.93, 0.085, 0.02, L.skin); b.seal();
  });
  rig(root, b, [body, head, legL, legR, kneeL, kneeR, armL, armR, elL, elR]);
  // whatever is in the hands follows the elbows, but is placed as if it hung from the shoulder
  const holdL = new THREE.Group(), holdR = new THREE.Group(); holdL.position.y = holdR.position.y = 0.27; elL.add(holdL); elR.add(holdR);
  const gun = new THREE.Group(); gun.visible = false; gun.position.set(0, GY, 0); gun.rotation.x = Math.PI / 2; holdR.add(gun);
  const shadow = blobShadow(0.9); root.add(shadow);
  return { root, body, head, legL, legR, armL, armR, kneeL, kneeR, elL, elR, holdL, holdR, gun, ax, shadow, look: L };
}
// walk/run cycle. k = speed 0..1, ph = phase, aim = pointing a gun, punch = 1..0. What the arms do with a gun depends on which one it is
const GY = -0.575, ARM1 = 0.27, ARM2 = 0.305;   // the fist, below the shoulder; upper arm; elbow to fist
const V = () => new THREE.Vector3(), _s = V(), _t = V(), _d = V(), _e = V(), _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _eu = new THREE.Euler();
// bend an arm so its fist lands on a spot (given in the body's space). The elbow goes down and out
function reach(arm, el, side, t) {
  _s.copy(arm.position); _d.copy(t).sub(_s); const d = Math.min(ARM1 + ARM2 - 0.004, Math.max(0.08, _d.length())); _d.normalize();
  const along = (ARM1 * ARM1 + d * d - ARM2 * ARM2) / (2 * d), off = Math.sqrt(Math.max(0, ARM1 * ARM1 - along * along));
  _e.set(side * 0.55, -1, -0.25); _e.addScaledVector(_d, -_e.dot(_d)).normalize();   // which way the elbow points
  _y.copy(_d).multiplyScalar(along).addScaledVector(_e, off);                        // shoulder to elbow
  _z.copy(_d).multiplyScalar(d).sub(_y).normalize();                                 // elbow to fist
  _y.normalize(); const bend = Math.acos(Math.max(-1, Math.min(1, _y.dot(_z))));
  _z.addScaledVector(_y, -_y.dot(_z)); if (_z.lengthSq() < 1e-6) _z.copy(_e).negate(); _z.normalize(); _y.negate(); _x.crossVectors(_y, _z);
  arm.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); el.rotation.set(-bend, 0, 0);
}
// two hands on it: the gun goes at (x, y, z) pointing along yaw/pitch, both arms reach for it
function twoHands(m, x, y, z, yaw, pitch, fore, turn = 0) {
  if (turn) { const s = Math.sin(-turn), c = Math.cos(turn); [x, z] = [x * c + z * s, z * c - x * s]; yaw -= turn; }   // given as seen from the front, before the shoulders turn
  _eu.set(-pitch, yaw, 0, 'YXZ'); const Q = _q2.setFromEuler(_eu);
  reach(m.armR, m.elR, -1, _t.set(x, y, z));
  m.gun.quaternion.copy(_q.copy(m.armR.quaternion).multiply(m.elR.quaternion).invert().multiply(Q));
  reach(m.armL, m.elL, 1, _t.fromArray(GUNS[m.gunKey].fore).setZ(GUNS[m.gunKey].fore[2] + fore).applyQuaternion(Q).add(_d.set(x, y, z)));
}
export function animPerson(m, ph, k, aim, punch) {
  const s = Math.sin(ph) * 0.75 * k, c = Math.cos(ph);
  const g = m.elR && m.gun.visible && !(punch > 0) ? m.gunKey : null, age = g ? (performance.now() - (m.shotAt || -1e9)) / 1000 : 9;   // age = time since the last shot
  let eL = -0.14 - 1.15 * k * k, eR = eL, turn = 0;   // elbows: loose when walking, bent when running. turn = the shoulders turn sideways behind a long gun
  m.armL.rotation.set(-s * 0.8, 0, 0); m.armR.rotation.set(s * 0.8, 0, 0);
  if (punch > 0) { m.armR.rotation.x = -Math.PI / 2 * Math.sin(Math.min(1, punch) * Math.PI); eR = -1.3 * (1 - Math.sin(Math.min(1, punch) * Math.PI)); }
  if (m.kneeL) { m.kneeL.rotation.x = 0.04 + Math.max(0, -c) * (0.5 + 0.8 * k) * k; m.kneeR.rotation.x = 0.04 + Math.max(0, c) * (0.5 + 0.8 * k) * k; m.elL.rotation.set(eL, 0, 0); m.elR.rotation.set(eR, 0, 0); }
  if (g === 'shotgun') {
    const kick = Math.max(0, 1 - age / 0.22), p = age > 0.26 && age < 0.62 ? Math.sin((age - 0.26) / 0.36 * Math.PI) * 0.1 : 0;   // kicks, then gets pumped
    if (aim) { turn = -0.72; twoHands(m, -0.17, 1.33 + kick * 0.03, 0.33 - kick * 0.1, 0, kick * 0.2, -p, turn); }
    else twoHands(m, -0.13, 1.03 + Math.abs(c) * 0.03 * k, 0.24, 1.05 + s * 0.12, 0.5, -p);   // across the chest
    m.pump.position.z = -p;
  } else if (g === 'smg' && aim) {
    const kick = Math.max(0, 1 - age / 0.07); turn = -0.5; twoHands(m, -0.1, 1.32, 0.33 - kick * 0.035, 0, kick * 0.05, 0, turn);
  } else if (g) {   // one hand
    const kick = g === 'pistol' ? Math.max(0, 1 - age / 0.17) : 0;
    if (aim) { m.armR.rotation.x = -Math.PI / 2 + 0.05 - kick * 0.08; m.elR.rotation.x = -kick * 0.2; m.gun.rotation.set(Math.PI / 2 - 0.05, 0, 0); }
    else { if (g === 'smg') m.elR.rotation.x = Math.min(eR, -0.75); m.gun.rotation.set(Math.PI / 2 - 0.25, 0, 0); }
  }
  if (m.elR) { m.body.rotation.y = turn; m.head.rotation.y = -turn; m.legL.rotation.set(s, -turn * 0.6, 0); m.legR.rotation.set(-s, -turn * 0.6, 0); } else { m.legL.rotation.x = s; m.legR.rotation.x = -s; }
  m.body.position.y = Math.abs(c) * 0.05 * k;
}
const straight = m => { if (m.elR) { m.body.rotation.y = m.head.rotation.y = 0; } };
export function setHandsUp(m) {
  straight(m); m.armL.rotation.set(Math.PI * 0.95, 0, -0.2); m.armR.rotation.set(Math.PI * 0.95, 0, 0.2); m.legL.rotation.set(0, 0, 0); m.legR.rotation.set(0, 0, 0);
  if (m.kneeL) { m.kneeL.rotation.x = m.kneeR.rotation.x = 0; m.elL.rotation.set(0, 0, 0); m.elR.rotation.set(0, 0, 0); }
}
// crouched down, hands over the head
export function crouch(m) { setHandsUp(m); m.legL.rotation.x = m.legR.rotation.x = -1.4; if (m.kneeL) { m.kneeL.rotation.x = m.kneeR.rotation.x = 1.5; m.elL.rotation.x = m.elR.rotation.x = -1.2; } m.body.position.y = -0.42; }

// ---------------------------------------------------------------- cars
// The shapes are made once per type: paint, glass, trim (tires, bumpers, lights). Paint is one shared material per color
const shapes = {}, paints = {};
let glassMat = null, lampMat = null, envTex = null, envK = 1;
export function carEnv(k) { envK = k; for (const c in paints) paints[c].envMapIntensity = k; if (glassMat) glassMat.envMapIntensity = k * 1.5; }
// something for the paint and the glass to reflect: a sky, the ground, some buildings
function env(renderer) {
  if (envTex || !renderer) return envTex;
  const s = new THREE.Scene(), sky = tex(8, 128, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#4a88cc'); q.addColorStop(0.42, '#9cc8ec'); q.addColorStop(0.52, '#f4e4cc'); q.addColorStop(1, '#e8d2b4'); g.fillStyle = q; g.fillRect(0, 0, w, h); }, false);
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); s.add(m); return m; };
  add(new THREE.SphereGeometry(300, 20, 12), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })); add(new THREE.CircleGeometry(290, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6a655c }), 0, -2, 0);
  for (let i = 0; i < 14; i++) add(new THREE.BoxGeometry(20, 20 + (i * 37) % 26, 20), new THREE.MeshBasicMaterial({ color: [0xb8a888, 0x8a6a58, 0x9aa4ac][i % 3] }), Math.cos(i * 0.45) * 70, 6, Math.sin(i * 0.45) * 70);
  const P = new THREE.PMREMGenerator(renderer); envTex = P.fromScene(s, 0.01, 0.1, 600).texture; P.dispose(); s.traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); sky.dispose(); return envTex;
}
let rend = null;
export const setCarRenderer = r => { rend = r; };
const paint = c => { const k = new THREE.Color(c).getHexString(); return paints[k] || (paints[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.3, envMap: env(rend), envMapIntensity: envK })); };
const glass = () => glassMat || (glassMat = new THREE.MeshStandardMaterial({ color: 0x18242c, roughness: 0.06, metalness: 0.6, envMap: env(rend), envMapIntensity: envK * 1.5 }));
const lamps = () => lampMat || (lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
const _v = new THREE.Vector3();
// pulls a list of shapes into one, smoothing the corners that are nearly flat and keeping the sharp ones
function merge(list) {
  const P = [], N = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.getAttribute('position'), n = p.count, fn = [], at = new Map();
    for (let i = 0; i < n; i += 3) { const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1).sub(a), c = _v.fromBufferAttribute(p, i + 2).sub(a); fn.push(b.cross(c)); }   // length = its size, so big faces count more
    const key = i => Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500);
    for (let i = 0; i < n; i++) { const k = key(i); let l = at.get(k); if (!l) at.set(k, l = []); l.push(fn[i / 3 | 0]); }
    for (let i = 0; i < n; i++) { const f = fn[i / 3 | 0], fl = f.length() || 1, s = new THREE.Vector3(); for (const q of at.get(key(i))) if (q.dot(f) > 0.72 * fl * (q.length() || 1)) s.add(q); s.normalize(); P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(s.x, s.y, s.z); }
    g0.dispose(); if (g !== g0) g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.computeBoundingSphere(); g.userData.shared = true; return g;
}
// a side view (z along the car, y up) pulled out to a width, with rounded edges. Points of 4 numbers are curves
function side(pts, wid, bev, x = 0) {
  const s = new THREE.Shape(); pts.forEach((p, i) => i ? p.length > 2 ? s.quadraticCurveTo(...p) : s.lineTo(...p) : s.moveTo(...p));
  const g = new THREE.ExtrudeGeometry(s, { depth: wid - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelOffset: -bev * 0.8, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(wid - 2 * bev) / 2); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0); return g;
}
// one wheel, hub at (X, Y, z). s = which side its face is on
function wheel(t, s, X, Y, z, wr) {
  const K = 16, tire = new THREE.Color('#1a1b1e'), rim = new THREE.Color('#c4c8ce'), hub = new THREE.Color('#5a5e66'), q = (r, x, k) => [x, Y + Math.cos(k / K * Math.PI * 2) * r, z + Math.sin(k / K * Math.PI * 2) * r];
  const o = X + s * 0.13, i0 = X - s * 0.13, flip = s < 0, quad = (A, B, D, E, n, c) => flip ? t.quad(B, A, E, D, n, [0, 0, 1, 1], c) : t.quad(A, B, D, E, n, [0, 0, 1, 1], c);
  for (let k = 0; k < K; k++) { const e = (k + 0.5) / K * Math.PI * 2, n = [0, Math.cos(e), Math.sin(e)]; quad(q(wr, i0, k), q(wr, i0, k + 1), q(wr, o - s * 0.03, k + 1), q(wr, o - s * 0.03, k), n, tire); quad(q(wr, o - s * 0.03, k), q(wr, o - s * 0.03, k + 1), q(wr * 0.66, o, k + 1), q(wr * 0.66, o, k), [s * 0.8, n[1] * 0.6, n[2] * 0.6], tire); quad(q(wr * 0.66, o, k), q(wr * 0.66, o, k + 1), q(0.05, o - s * 0.035, k + 1), q(0.05, o - s * 0.035, k), [s, 0, 0], k % 4 < 2 ? rim : hub); quad(q(0.05, o - s * 0.02, k), q(0.05, o - s * 0.02, k + 1), q(0, o, k + 1), q(0, o, k), [s, 0, 0], rim); }
}
function shape(type) {
  if (shapes[type]) return shapes[type];
  const C = CARS[type], l = C.len / 2, w = C.wid / 2, y0 = 0.27, y1 = 0.32 + C.bodyH, wz = l * 0.66, big = type === 'armored' ? 1.25 : type === 'pickup' || type === 'van' ? 1.08 : 1, wr = 0.36 * big, ar = wr + 0.08;
  const body = [], win = [], t = new MB(), lit = new MB(), axle = new MB(), left = new MB(), right = new MB();
  // ---- the body, with round cutouts over the wheels
  const arch = z => { const a = []; for (let i = 0; i <= 8; i++) { const q = Math.PI - i / 8 * Math.PI; a.push([z + Math.cos(q) * ar, Math.max(y0, wr + Math.sin(q) * ar)]); } return a; };
  const nose = type === 'van' ? 0.16 : type === 'armored' ? 0.12 : 0.34;   // how far the hood rounds over
  body.push(side([[-l + 0.1, y0], ...arch(-wz), ...arch(wz), [l - 0.1, y0], [l, y0, l, y0 + 0.14], [l, y1 - 0.2], [l - 0.02, y1 - 0.04, l - nose, y1], [-l + 0.22, y1 + 0.02], [-l, y1, -l, y1 - 0.18], [-l, y0 + 0.14], [-l, y0, -l + 0.1, y0]], C.wid, 0.09));
  // ---- the cabin: glass all around, then the roof and the posts in the car's color
  const cl = l * C.cabL * 2, cz = l * C.cabOff, a = cz - cl / 2, b = cz + cl / 2, h = C.cabH, yt = y1 + h, W = C.wid - 0.16;
  const rk = type === 'van' ? 0.06 : type === 'pickup' || type === 'armored' ? 0.1 : type === 'muscle' ? 0.75 : type === 'hatch' ? 0.22 : 0.5, fr = type === 'van' ? 0.42 : type === 'armored' ? 0.2 : 0.5;   // how far the back and front glass lean
  const fb = type === 'van' || type === 'armored' ? 0.18 : 0.28, hull = (o) => [[a - 0.08 - o, y1 - 0.05], [b + fb + o, y1 - 0.05], [b + fb - fr + o, yt - 0.05], [b + fb - fr - 0.06, yt, b + fb - fr - 0.2, yt], [a + rk + 0.1, yt], [a + rk - o, yt, a + rk - 0.05 - o, yt - 0.08]];
  win.push(side(hull(0), W - 0.04, 0.1));
  const rf = b + fb - fr;
  body.push(side([[a + rk - 0.1, yt - 0.05], [rf + 0.04, yt - 0.05], [rf - 0.08, yt + 0.035, rf - 0.25, yt + 0.035], [a + rk + 0.12, yt + 0.035], [a + rk - 0.02, yt + 0.035, a + rk - 0.1, yt - 0.05]], W - 0.02, 0.05));   // roof
  const post = (z0, z1, t0, t1) => body.push(side([[z0, y1 - 0.03], [z1, y1 - 0.03], [t1, yt - 0.02], [t0, yt - 0.02]], W, 0.03));
  for (const s of [-1, 1]) body.push(side([[b + fb - 0.11, y1 - 0.03], [b + fb + 0.02, y1 - 0.03], [rf + 0.03, yt - 0.02], [rf - 0.09, yt - 0.02]], 0.09, 0.03, s * (W / 2 - 0.045)));   // windshield posts
  const m = (a + b) / 2;
  if (type === 'van') post(a - 0.09, m + 0.35, a + rk - 0.07, m + 0.33); else if (type !== 'pickup' && type !== 'armored') { post(m - 0.02, m + 0.1, m + 0.02, m + 0.12); for (const s of [-1, 1]) body.push(side([[a - 0.1, y1 - 0.03], [a + 0.12, y1 - 0.03], [a + rk + 0.14, yt - 0.02], [a + rk - 0.07, yt - 0.02]], 0.09, 0.03, s * (W / 2 - 0.045))); }
  if (C.bed) { for (const s of [-1, 1]) body.push(side([[-l + 0.03, y1 - 0.05], [a - 0.1, y1 - 0.05], [a - 0.1, y1 + 0.2], [-l + 0.03, y1 + 0.2]], 0.12, 0.03, s * (w - 0.08))); body.push(side([[-l + 0.02, y1 - 0.1], [-l + 0.13, y1 - 0.1], [-l + 0.13, y1 + 0.2], [-l + 0.02, y1 + 0.2]], C.wid - 0.1, 0.03)); t.box(-w + 0.12, y1, -l + 0.1, w - 0.12, y1 + 0.045, a - 0.1, '#1e1e20'); }
  if (type === 'muscle') { t.round(-0.3, y1 - 0.02, l * 0.42, 0.3, y1 + 0.07, l * 0.78, 0.04, '#1a1a1c'); body.push(side([[-l - 0.02, y1 + 0.12], [-l + 0.3, y1 + 0.1], [-l + 0.3, y1 + 0.14], [-l - 0.02, y1 + 0.17]], C.wid - 0.16, 0.015)); for (const s of [-1, 1]) t.box(s * 0.6 - 0.03, y1 - 0.05, -l + 0.1, s * 0.6 + 0.03, y1 + 0.13, -l + 0.16, '#1a1a1c'); }
  if (type === 'armored') {   // a tall steel box behind the cab, back doors, a gold stripe
    const by = y1 + 1.35, z1 = a - 0.1; t.round(-w + 0.02, y1 - 0.03, -l + 0.06, w - 0.02, by, z1, 0.08, '#6a7a6a'); t.round(-w, y1 + 0.5, -l + 0.1, w, y1 + 0.64, z1 - 0.04, 0.02, '#f0c838');
    for (const s of [-1, 1]) { t.round(s > 0 ? 0.03 : -w + 0.22, y1 + 0.08, -l - 0.02, s > 0 ? w - 0.22 : -0.03, by - 0.14, -l + 0.1, 0.02, '#4a564a'); t.round(s * 0.35 - 0.16, by - 0.5, -l - 0.035, s * 0.35 + 0.16, by - 0.28, -l, 0.01, '#101418'); }
  }
  // ---- wheels, trim, lights. The wheels go in twice: baked into the trim (parked and far-off cars), and loose ones that turn
  const fixed = new MB();
  for (const s of [-1, 1]) {
    for (const z of [-wz, wz]) { wheel(fixed, s, s * (w - 0.12), wr, z, wr); wheel(z < 0 ? axle : s > 0 ? left : right, s, z < 0 ? s * (w - 0.12) : 0, 0, 0, wr); }
    t.round(s * (w + 0.05) - 0.07, y1 + 0.02, b + fb - 0.3, s * (w + 0.05) + 0.07, y1 + 0.15, b + fb - 0.18, 0.03, '#1e1f22');   // mirrors
    for (const z of type === 'van' || type === 'pickup' || type === 'armored' || type === 'muscle' ? [m - 0.05] : [m + 0.32, m - 0.55]) t.round(s * (w - 0.005) - 0.018, y1 - 0.17, z - 0.09, s * (w - 0.005) + 0.018, y1 - 0.13, z + 0.09, 0.01, '#d0d4d8');   // handles
    const head = (q, e, c) => q.round(s * (w - 0.33) - 0.2, y1 - 0.31, l - 0.06, s * (w - 0.33) + 0.2, y1 - 0.15, l + 0.022 + e, 0.04, c), tail = (q, e, c) => q.round(s * (w - 0.31) - 0.19, y1 - 0.31, -l - 0.022 - e, s * (w - 0.31) + 0.19, y1 - 0.17, -l + 0.06, 0.04, c);
    head(t, 0, '#f4f2e8'); tail(t, 0, '#b81a1a'); head(lit, 0.006, '#fff8dc'); tail(lit, 0.006, '#ff2a20');
  }
  t.round(-w + 0.03, y0 + 0.01, l - 0.1, w - 0.03, y0 + 0.17, l + 0.06, 0.05, '#2a2b2e'); t.round(-w + 0.03, y0 + 0.01, -l - 0.06, w - 0.03, y0 + 0.17, -l + 0.1, 0.05, '#2a2b2e');   // bumpers
  t.round(-w * 0.44, y1 - 0.32, l - 0.05, w * 0.44, y1 - 0.14, l + 0.018, 0.03, '#141517'); t.round(-0.21, y0 + 0.2, -l - 0.025, 0.21, y0 + 0.35, -l + 0.02, 0.01, '#f2f2ee');   // grille, plate
  t.box(-w + 0.14, 0.2, -l + 0.2, w - 0.14, y0 + 0.1, l - 0.2, '#0e0e10');   // the underside
  if (type === 'cruiser') {   // black doors, a push bar, a star
    for (const s of [-1, 1]) { const x = s * (w + 0.002); t.round(Math.min(x, x - s * 0.03), y0 + 0.13, -l * 0.36, Math.max(x, x - s * 0.03), y1 - 0.1, l * 0.36, 0.014, '#17181c'); t.round(Math.min(x, x + s * 0.012), y0 + 0.24, m - 0.02, Math.max(x, x + s * 0.012), y0 + 0.44, m + 0.2, 0.01, '#f0c838'); }
    for (const x of [-0.35, 0.35]) t.round(x - 0.03, y0 + 0.1, l + 0.04, x + 0.03, y1 - 0.02, l + 0.12, 0.02, '#1a1a1c'); t.round(-0.5, y1 - 0.14, l + 0.05, 0.5, y1 - 0.08, l + 0.12, 0.02, '#1a1a1c');
    t.round(-0.56, yt + 0.02, cz - 0.16, 0.56, yt + 0.07, cz + 0.16, 0.02, '#17181c');
  }
  const all = new MB(); for (const k of ['p', 'n', 'u', 'c']) all[k] = t[k].concat(fixed[k]);
  const own = g => { g.userData.shared = true; return g; };
  return shapes[type] = { body: merge(body), win: merge(win), trim: own(all.geo()), bare: own(t.geo()), axle: own(axle.geo()), left: own(left.geo()), right: own(right.geo()), wr, wz, wx: w - 0.12, lit: own(lit.geo()), yt, rf };
}
const shared = m => { m.userData.shared = true; return m; };
export function makeCar(type, color) {
  const C = CARS[type], S = shape(type), root = new THREE.Group();
  const mesh = casts(shared(new THREE.Mesh(S.body, paint(color)))), win = casts(shared(new THREE.Mesh(S.win, glass()))), trim = shared(new THREE.Mesh(S.trim, VS)); trim.receiveShadow = true; if (type === 'armored') trim.castShadow = true;
  root.add(mesh, win, trim);
  const shadow = blobShadow(1); shadow.scale.set(C.wid * 1.5, 1, C.len * 1.2); root.add(shadow);
  const head = new THREE.Object3D(); head.visible = false;   // somebody is driving (the glass is too dark to see them)
  let bar = null;
  if (type === 'cruiser' || type === 'unmarked') {
    bar = { red: new THREE.MeshBasicMaterial({ color: 0x400000, toneMapped: false }), blue: new THREE.MeshBasicMaterial({ color: 0x000040, toneMapped: false }) };
    const geoL = new THREE.BoxGeometry(0.5, 0.14, 0.26), r = new THREE.Mesh(geoL, bar.red), bl = new THREE.Mesh(geoL, bar.blue), cz = C.len / 2 * C.cabOff;
    if (type === 'cruiser') { r.position.set(-0.29, S.yt + 0.13, cz); bl.position.set(0.29, S.yt + 0.13, cz); }
    else { r.position.set(-0.45, S.yt - 0.1, S.rf + 0.07); bl.position.set(0.45, S.yt - 0.1, S.rf + 0.07); r.scale.set(0.5, 0.5, 0.3); bl.scale.set(0.5, 0.5, 0.3); }
    root.add(r, bl); bar.geo = geoL;
  }
  // night, with somebody driving: lights on, and the glow on the road ahead
  const hl = shared(new THREE.Mesh(hlGeo(), hlMat())); hl.position.set(0, 0.04, C.len / 2 + 6.6); hl.visible = false; root.add(hl);
  const on = shared(new THREE.Mesh(S.lit, lamps())); on.position.set(-hl.position.x, -hl.position.y, -hl.position.z); hl.add(on);
  return { root, mesh, win, trim, shadow, head, bar, hl, S, wheels: null, roll: 0 };
}
// turning wheels. on = close enough to see them: swap the baked-in ones for loose ones. dist = how far it just rolled, steer = front wheel angle (+ = left)
export function spinWheels(m, on, dist = 0, steer = 0) {
  const S = m.S;
  if (on && !m.wheels) { m.wheels = ['axle', 'left', 'right'].map(k => { const w = shared(new THREE.Mesh(S[k], m.trim.material)); w.receiveShadow = true; w.rotation.order = 'YXZ'; w.position.set(k === 'left' ? S.wx : k === 'right' ? -S.wx : 0, S.wr, k === 'axle' ? -S.wz : S.wz); m.root.add(w); return w; }); m.live = false; }
  if (!m.wheels) return;
  if (on !== m.live) { m.live = on; m.trim.geometry = on ? S.bare : S.trim; for (const w of m.wheels) w.visible = on; }
  if (!on) return;
  m.roll = (m.roll + dist / S.wr) % (Math.PI * 2); m.wheels.forEach((w, i) => { w.rotation.x = m.roll; w.rotation.y = i ? steer : 0; });
}
export function paintCar(m, color) { m.mesh.material = paint(color); }
let _hlg = null, _hlm = null, burnt = null;
function hlGeo() { if (!_hlg) { _hlg = new THREE.PlaneGeometry(7, 13); _hlg.rotateX(-Math.PI / 2); } return _hlg; }
// headlight cone: canvas top = at the car (narrow + bright), widening and fading out ahead
function hlMat() { if (!_hlm) { const t = tex(32, 64, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,240,190,.7)'); r.addColorStop(0.55, 'rgba(255,240,190,.32)'); r.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(w * 0.36, 0); g.lineTo(w * 0.64, 0); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }, false); _hlm = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); } return _hlm; }
export function burnCar(car) {   // charred
  if (!burnt) burnt = new THREE.MeshLambertMaterial({ color: 0x4a403a });
  const m = car.m; m.mesh.material = m.win.material = m.trim.material = burnt; if (m.wheels) for (const w of m.wheels) w.material = burnt;
}
