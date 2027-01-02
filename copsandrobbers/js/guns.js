// The guns: real shapes, with the middle of the grip (where the hand goes) at 0,0,0. +z = where it points, +y = up.
// How people hold them is in models.js.
import { THREE, MB } from './gfx.js';
import { frame, tube } from './furniture.js';

// muzzle = the end of the barrel, fore = where the other hand goes, sil = where a silencer screws on
export const GUNS = {
  pistol: { muzzle: [0, 0.078, 0.23], sil: [0, 0.078, 0.225] },
  smg: { muzzle: [0, 0.07, 0.36], fore: [0, 0.015, 0.215], sil: [0, 0.07, 0.35] },
  shotgun: { muzzle: [0, 0.075, 0.72], fore: [0, 0.02, 0.27] },
};
const M1 = '#5a606c', M2 = '#3a3e47', M3 = '#24262c', LT = '#8a919e', WD = '#9a5c32', WD2 = '#7a4524';
const cache = {};
// key: pistol, smg, shotgun, pump (the shotgun's sliding part), silencer
export function gunGeo(key) {
  if (cache[key]) return cache[key];
  const b = new MB(), F = frame(b, -0.5, -0.5, 0.5, 0.5), r = (x0, y0, z0, x1, y1, z1, c, q = 0.008) => b.round(x0, y0, z0, x1, y1, z1, q, c), t = (y, z0, z1, rad, c, K = 10) => tube(b, [0, y, z0], [0, y, z1], rad, c, K);
  const lean = (w, z0, y0, z1, y1, th, c) => F.lean(0.5 - w, 0.5 + w, z0 + 0.5, y0, z1 + 0.5, y1, th, c);   // a slab between two points: grips, magazines, stocks
  // a flat side shape (z, y points, going around) with a thickness, edges shaved a little
  const plate = (w, pts, c) => {
    const cz = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4, inn = pts.map(([z, y]) => [z + (cz - z) * 0.1, y + (cy - y) * 0.16]), W = w * 0.62, q = (a, b2, d, e, n) => { const u = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], k = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; const C = new THREE.Color(c); k > 0 ? b.quad(a, b2, d, e, n, [0, 0, 1, 1], C) : b.quad(e, d, b2, a, n, [0, 0, 1, 1], C); };
    for (const s of [-1, 1]) q(...inn.map(([z, y]) => [s * w, y, z]), [s, 0, 0]);
    pts.forEach((p, i) => { const j = (i + 1) % 4, r0 = pts[j], dz = r0[0] - p[0], dy = r0[1] - p[1], l = Math.hypot(dz, dy), sg = (-dy * (p[0] - cz) + dz * (p[1] - cy)) > 0 ? 1 : -1, nz = -dy / l * sg, ny = dz / l * sg;
      q([-W, p[1], p[0]], [W, p[1], p[0]], [W, r0[1], r0[0]], [-W, r0[1], r0[0]], [0, ny, nz]);
      for (const s of [-1, 1]) q([s * W, p[1], p[0]], [s * W, r0[1], r0[0]], [s * w, inn[j][1], inn[j][0]], [s * w, inn[i][1], inn[i][0]], [s * 0.75, ny * 0.66, nz * 0.66]); });
  };
  const guard = (z0, z1, y) => { r(-0.007, y, z0, 0.007, y + 0.01, z1, M3, 0.003); r(-0.007, y, z1 - 0.01, 0.007, 0.045, z1, M3, 0.003); lean(0.005, (z0 + z1) / 2 + 0.005, y + 0.014, (z0 + z1) / 2 - 0.004, 0.045, 0.008, LT); };   // trigger guard + trigger
  if (key === 'pistol') {
    r(-0.027, 0.052, -0.075, 0.027, 0.108, 0.205, M1, 0.01); r(-0.023, 0.026, -0.062, 0.023, 0.056, 0.185, M2, 0.007);   // slide, frame
    for (let i = 0; i < 5; i++) r(-0.0285, 0.06, -0.064 + i * 0.013, 0.0285, 0.1, -0.058 + i * 0.013, M3, 0.001);      // ridges at the back of the slide
    r(-0.0285, 0.078, 0.04, -0.02, 0.1, 0.1, M3, 0.002); t(0.082, 0.2, 0.23, 0.013, LT); t(0.082, 0.2285, 0.2315, 0.008, '#0c0c0e');   // where the shells come out, barrel
    lean(0.021, 0.018, 0.04, -0.028, -0.125, 0.062, M3); r(-0.024, -0.136, -0.085, 0.024, -0.12, -0.012, M2, 0.005);     // grip, bottom of the magazine
    guard(0.018, 0.095, -0.012); r(-0.004, 0.106, 0.185, 0.004, 0.12, 0.197, '#f4f4f4', 0.001); for (const s of [-1, 1]) r(s * 0.013 - 0.005, 0.106, -0.07, s * 0.013 + 0.005, 0.12, -0.058, M3, 0.001);   // sights
  } else if (key === 'smg') {
    r(-0.03, 0.03, -0.14, 0.03, 0.115, 0.2, M2, 0.01); r(-0.024, 0.11, -0.12, 0.024, 0.124, 0.19, M3, 0.003); for (let i = 0; i < 9; i++) r(-0.02, 0.122, -0.11 + i * 0.033, 0.02, 0.131, -0.094 + i * 0.033, M1, 0.001);   // body, rail on top
    r(-0.0325, 0.072, 0.0, -0.026, 0.1, 0.08, '#14151a', 0.002); tube(b, [0.03, 0.09, 0.05], [0.055, 0.09, 0.05], 0.008, LT, 7);
    r(-0.026, 0.028, 0.19, 0.026, 0.1, 0.285, M3, 0.012); t(0.07, 0.28, 0.36, 0.014, M1); t(0.07, 0.33, 0.352, 0.019, M3); t(0.07, 0.3585, 0.3615, 0.008, '#0c0c0e');   // front end, barrel
    lean(0.02, 0.012, 0.035, -0.022, -0.12, 0.056, M3); guard(0.014, 0.08, -0.008);
    lean(0.016, 0.15, 0.03, 0.185, -0.2, 0.05, M1); lean(0.0165, 0.18, -0.165, 0.186, -0.205, 0.054, M3);   // the long magazine
    r(-0.036, 0.085, -0.15, -0.028, 0.1, 0.12, LT, 0.003); r(0.028, 0.085, -0.15, 0.036, 0.1, 0.12, LT, 0.003); r(-0.036, 0.02, -0.16, 0.036, 0.105, -0.145, M3, 0.005);   // folded stock
    r(-0.004, 0.13, 0.175, 0.004, 0.152, 0.187, '#f4f4f4', 0.001); r(-0.014, 0.13, -0.11, 0.014, 0.15, -0.1, M3, 0.002);
  } else if (key === 'shotgun') {
    r(-0.029, 0.01, -0.07, 0.029, 0.1, 0.15, M2, 0.012); r(-0.031, 0.05, 0.02, -0.026, 0.082, 0.11, LT, 0.002);   // receiver
    t(0.075, 0.14, 0.72, 0.019, M1, 12); t(0.035, 0.14, 0.6, 0.016, M3, 10); t(0.075, 0.7185, 0.7215, 0.013, '#0c0c0e'); r(-0.022, 0.02, 0.575, 0.022, 0.09, 0.592, M3, 0.004); tube(b, [0, 0.098, 0.7], [0, 0.103, 0.7], 0.007, '#f0c030', 6);   // barrel, tube under it, bead
    // wooden stock: the wrist behind the receiver (where the hand goes), then it deepens toward the shoulder
    plate(0.021, [[0.02, 0.085], [0.03, 0.012], [-0.09, -0.045], [-0.075, 0.04]], WD); plate(0.0235, [[-0.07, 0.042], [-0.085, -0.045], [-0.315, -0.125], [-0.305, 0.03]], WD); plate(0.0245, [[-0.304, 0.034], [-0.314, -0.13], [-0.336, -0.128], [-0.328, 0.032]], '#1c1614');
    guard(0.002, 0.07, -0.032);
  } else if (key === 'pump') { r(-0.03, 0.0, 0.2, 0.03, 0.062, 0.36, WD, 0.014); for (let i = 0; i < 6; i++) r(-0.0315, 0.006, 0.215 + i * 0.023, 0.0315, 0.056, 0.223 + i * 0.023, WD2, 0.003); }
  else { t(0, 0, 0.17, 0.022, M3, 12); t(0, 0.012, 0.02, 0.0235, M1, 12); t(0, 0.15, 0.158, 0.0235, M1, 12); t(0, 0.1685, 0.1715, 0.009, '#060607'); }
  const g = b.geo(); g.userData.shared = true; return cache[key] = g;
}
