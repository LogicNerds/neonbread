// Shared game state and small helpers.
export const G = {
  mode: 'boot',          // boot | title | creator | play | safe | dialog | paused | over
  t: 0,                  // game clock (seconds, only while playing)
  dt: 0,
  gore: 'max',
  night: false,
  save: null,            // persistent progress (see save.js)
  player: null,
  peds: [], cars: [], cops: [], pickups: [], markers: [],
  heat: 0, heatSeen: 0, rivalOut: false,
  mission: null,         // running mission object
  hud: { toast: [], prompt: '', objective: '', area: '', areaT: 0, progress: null, meter: null },
  frozen: false,         // world update paused (dialog / menus)
  dev: 'key',            // key | touch | pad
  camYaw: 0, camPitch: 0.28, lookT: 0,
};

export const $ = id => document.getElementById(id);
export const rand = (a, b) => a + Math.random() * (b - a);
export const irand = (a, b) => Math.floor(rand(a, b + 1));
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));
export const angWrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const angTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);   // heading from a to b (0 = +z)
export const fmt$ = n => '$' + Math.floor(n).toLocaleString('en-US');
export const isCoarse = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
export const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

// max health: 100, plus up to +20 from working out at home (once a day, +2 each)
export const hpMax = () => 100 + Math.min(20, (G.save && G.save.fit) || 0);
