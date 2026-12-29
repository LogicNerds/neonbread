// Screens (title, creator, safe house, shops, pause, results), dialogue boxes with portraits,
// menu navigation (keyboard / controller / touch) and the in-game HUD.
import { THREE, R } from './gfx.js';
import { CITY, blockAt, rayHit } from './city.js';
import { G, $, clamp, fmt$, angWrap } from './state.js';
import { In, takeMenu } from './input.js';
import { Snd } from './audio.js';
import { NAMES, NBX, NBZ, BLK, ROAD, roadX, roadZ, blkMinX, blkMinZ, HALFX, HALFZ, WEAPONS, CORE0, CORE1 } from './config.js';
import { heatLevel, HEAT } from './world.js';
import { ammo } from './play.js';
import { rankName, credBand } from './economy.js';
import { xpFor } from './config.js';
import { mapPlaces, drawIcon, MC } from './marks.js';

// ---------------------------------------------------------------- screens + menus
const UI = { stack: [], menus: {} };
export function show(id) { document.querySelectorAll('#stage .screen').forEach(s => s.classList.toggle('on', s.id === id)); UI.cur = id; }
export function hideScreens() { document.querySelectorAll('#stage .screen').forEach(s => s.classList.remove('on')); UI.cur = null; }
export const curScreen = () => UI.cur;
// items: { label, sub, action, left, right, cls, dis, value }
export function menu(id, items, opt = {}) {
  const el = $(id); el.innerHTML = '';
  const m = UI.menus[id] = { el, items, foc: 0, back: opt.back || null, born: performance.now() };
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'btn' + (it.cls ? ' ' + it.cls : '') + (it.dis ? ' dis' : '') + (it.left ? ' row' : '');
    b.dataset.i = i;
    paintItem(b, it);
    b.addEventListener('click', e => {
      e.preventDefault(); Snd.unlock();
      if (performance.now() - (G.tapT || 0) < 500) return;   // a tap on an in-game button that opened this menu must not also press a button in it (phone ghost tap)
      if (it.left && e.target.dataset.arrow) { (e.target.dataset.arrow === 'l' ? it.left : it.right)(); Snd.sfx('select'); refresh(id); return; }
      if (it.dis) { Snd.sfx('deny'); return; }
      m.foc = i; Snd.sfx('select'); it.action && it.action(); if (it.left && !it.action) { it.right(); refresh(id); }
    });
    b.addEventListener('mouseenter', () => { if (G.dev === 'key') { m.foc = i; paint(id); } });
    el.appendChild(b);
  });
  m.foc = Math.min(opt.foc || 0, items.length - 1);
  while (m.items[m.foc] && m.items[m.foc].dis && m.foc < items.length - 1) m.foc++;
  paint(id);
  return m;
}
function paintItem(b, it) {
  const lab = typeof it.label === 'function' ? it.label() : it.label;
  const sub = it.sub ? (typeof it.sub === 'function' ? it.sub() : it.sub) : '';
  if (it.left) b.innerHTML = '<span class="arr" data-arrow="l">&lt;</span><span class="lab">' + lab + '</span><span class="arr" data-arrow="r">&gt;</span>' + (sub ? '<small>' + sub + '</small>' : '');
  else b.innerHTML = '<span class="lab">' + lab + '</span>' + (sub ? '<small>' + sub + '</small>' : '');
}
export function refresh(id) { const m = UI.menus[id]; if (!m) return; [...m.el.children].forEach((b, i) => { const it = m.items[i]; paintItem(b, it); b.classList.toggle('dis', !!it.dis); }); paint(id); }
function paint(id) { const m = UI.menus[id]; if (!m) return; [...m.el.children].forEach((b, i) => b.classList.toggle('sel', i === m.foc && G.dev !== 'touch')); const b = m.el.children[m.foc]; if (b && b.scrollIntoView && G.dev !== 'touch') b.scrollIntoView({ block: 'nearest' }); }
// keyboard / controller navigation of the visible screen's first menu (or the dialog)
export function navMenus() {
  const e = takeMenu();
  if (DLG.on) { dialogNav(e); return; }
  if (!UI.cur) return;
  const scr = $(UI.cur); if (!scr) return;
  const mEl = scr.querySelector('.menu'); if (!mEl) return;
  const m = UI.menus[mEl.id]; if (!m || !m.items.length) return;
  const n = m.items.length;
  const step = d => { let i = m.foc; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!m.items[i].dis) break; } if (i !== m.foc) { m.foc = i; Snd.sfx('click'); paint(mEl.id); } };
  if (e.up) step(-1); if (e.down) step(1);
  const it = m.items[m.foc];
  if (it && it.left && (e.left || e.right)) { (e.left ? it.left : it.right)(); Snd.sfx('select'); refresh(mEl.id); }
  if (e.ok && it && performance.now() - m.born > 250) { if (it.dis) Snd.sfx('deny'); else { Snd.sfx('select'); if (it.action) it.action(); else if (it.right) { it.right(); refresh(mEl.id); } } }
  if (e.back && m.back) { Snd.sfx('back'); m.back(); }
}

// ---------------------------------------------------------------- portraits (pixel faces drawn in code)
const FACES = {
  fixer: { skin: '#7a4a2a', hair: '#1a1410', style: 'buzz', shirt: '#2a2a2e', extra: 'chain' },
  boss: { skin: '#c8946a', hair: '#9a9a9a', style: 'slick', shirt: '#3a1a1e', extra: 'stache' },
  rival: { skin: '#b88660', hair: '#2a1e14', style: 'short', shirt: '#1e1a18', extra: 'tie' },
  chop: { skin: '#e0ac82', hair: '#6a1a12', style: 'cap', shirt: '#4a5a3a', extra: 'grease' },
  gang: { skin: '#a06a42', hair: '#111', style: 'bandana', shirt: '#2a3a5a' },
  debtor: { skin: '#f1c9a5', hair: '#8a5a2a', style: 'short', shirt: '#8a7a5a', extra: 'sweat' },
  narrator: null,
};
export function drawPortrait(cv, who) {
  const g = cv.getContext('2d'); cv.width = 24; cv.height = 24; g.imageSmoothingEnabled = false;
  g.fillStyle = '#0b0d14'; g.fillRect(0, 0, 24, 24);
  let f = FACES[who];
  if (who === 'player' && G.save) { const c = G.save.char; f = { skin: c.skin, hair: c.hairCol, style: c.hat === 'cap' ? 'cap' : c.hat === 'beanie' ? 'beanie' : c.hair, shirt: c.shirt, extra: c.face === 'shades' ? 'shades' : null }; }
  if (!f) { g.fillStyle = '#3a3e4a'; g.fillRect(9, 6, 6, 12); return; }
  g.fillStyle = f.shirt; g.fillRect(3, 19, 18, 5);
  g.fillStyle = f.skin; g.fillRect(6, 5, 12, 14); g.fillRect(10, 18, 4, 2);
  g.fillStyle = '#111'; g.fillRect(8, 10, 2, 2); g.fillRect(14, 10, 2, 2);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(6, 15, 12, 1); g.fillStyle = '#5a2a22'; g.fillRect(10, 15, 4, 1);
  g.fillStyle = f.hair;
  if (f.style === 'short' || f.style === 'slick') { g.fillRect(6, 3, 12, 4); g.fillRect(5, 5, 2, 5); g.fillRect(17, 5, 2, 5); }
  if (f.style === 'buzz') g.fillRect(6, 4, 12, 2);
  if (f.style === 'long') { g.fillRect(5, 3, 14, 4); g.fillRect(4, 5, 3, 14); g.fillRect(17, 5, 3, 14); }
  if (f.style === 'bun') { g.fillRect(6, 3, 12, 4); g.fillRect(10, 0, 4, 3); }
  if (f.style === 'cap') { g.fillStyle = '#1e3a6a'; g.fillRect(5, 2, 14, 5); g.fillRect(5, 7, 16, 1); }
  if (f.style === 'beanie') { g.fillStyle = '#2a2a2e'; g.fillRect(5, 1, 14, 7); }
  if (f.style === 'bandana') { g.fillStyle = '#2a8ad8'; g.fillRect(5, 3, 14, 4); }
  if (f.extra === 'stache') { g.fillStyle = '#9a9a9a'; g.fillRect(8, 14, 8, 1); }
  if (f.extra === 'chain') { g.fillStyle = '#e8c030'; g.fillRect(8, 20, 8, 1); }
  if (f.extra === 'tie') { g.fillStyle = '#e8e4dc'; g.fillRect(10, 19, 4, 5); g.fillStyle = '#5a1e1e'; g.fillRect(11, 20, 2, 4); }
  if (f.extra === 'grease') { g.fillStyle = '#2a2a2a'; g.fillRect(15, 13, 2, 1); }
  if (f.extra === 'sweat') { g.fillStyle = '#a8d8ff'; g.fillRect(17, 8, 1, 2); }
  if (f.extra === 'shades') { g.fillStyle = '#050505'; g.fillRect(7, 9, 10, 3); }
}
const WHO = () => ({ fixer: NAMES.fixer, boss: NAMES.boss, rival: NAMES.rivalFull, chop: NAMES.chop, gang: 'SELLER', debtor: 'THEY OWE', player: 'YOU', narrator: '' });

// ---------------------------------------------------------------- dialogue
const DLG = { on: false, lines: [], i: 0, shown: 0, done: null, choice: null, cb: null, t: 0 };
export const dialogOn = () => DLG.on;
export function say(lines, done) {
  if (DLG.on) { // queue behind the current one
    const prev = DLG.done; DLG.lines = DLG.lines.concat(lines); DLG.done = () => { if (prev) prev(); if (done) done(); }; return;
  }
  DLG.on = true; DLG.lines = lines.slice(); DLG.i = 0; DLG.done = done || null; DLG.choice = null;
  $('dialog').classList.add('on'); G.frozen = true; showLine();
}
export function choose(lines, options, cb) {
  say(lines, null);
  DLG.choice = options; DLG.cb = cb;
  showLine();
}
function showLine() {
  const [who, text] = DLG.lines[DLG.i];
  drawPortrait($('dlgFace'), who);
  $('dlgFace').style.display = who === 'narrator' ? 'none' : 'block';
  $('dlgName').textContent = WHO()[who] || who.toUpperCase();
  $('dlgName').className = who === 'rival' ? 'blue' : who === 'narrator' ? 'gray' : '';
  DLG.text = text; DLG.shown = 0; DLG.t = 0;
  $('dlgText').textContent = '';
  $('dlgText').className = who === 'narrator' ? 'narr' : '';
  $('dlgOpts').innerHTML = '';
  $('dlgMore').textContent = '';
}
export function tickDialog(dt) {
  if (!DLG.on) return;
  DLG.t += dt;
  const n = Math.min(DLG.text.length, Math.floor(DLG.t * 55));
  if (n !== DLG.shown) { DLG.shown = n; $('dlgText').textContent = DLG.text.slice(0, n); if (n % 3 === 0) Snd.sfx('type'); }
  const last = DLG.i === DLG.lines.length - 1;
  if (DLG.shown >= DLG.text.length) {
    if (last && DLG.choice && !$('dlgOpts').children.length) {
      DLG.choice.forEach((o, i) => { const b = document.createElement('button'); b.className = 'btn' + (i === 0 ? ' sel' : ''); b.textContent = o; b.addEventListener('click', e => { e.stopPropagation(); pickChoice(i); }); $('dlgOpts').appendChild(b); });
      DLG.foc = 0;
    } else if (!DLG.choice || !last) $('dlgMore').textContent = G.dev === 'touch' ? 'TAP ▶' : G.dev === 'pad' ? 'CROSS ▶' : 'ENTER ▶';
  }
}
function advance() {
  if (DLG.shown < DLG.text.length) { DLG.t = 99; return; }
  if (DLG.choice && DLG.i === DLG.lines.length - 1) return;
  DLG.i++;
  if (DLG.i >= DLG.lines.length) closeDialog(); else showLine();
}
function closeDialog() {
  DLG.on = false; $('dialog').classList.remove('on'); G.frozen = false;
  G.actBlockUntil = performance.now() + 350;   // the press that closed the dialog must not also act in the game (e.g. GET OUT of your car)
  const d = DLG.done; DLG.done = null; if (d) d();
}
function pickChoice(i) {
  const cb = DLG.cb; DLG.choice = null; DLG.cb = null; Snd.sfx('select');
  closeDialog(); if (cb) cb(i);
}
function dialogNav(e) {
  const opts = $('dlgOpts').children;
  if (opts.length) {
    if (e.up || e.left) DLG.foc = (DLG.foc + opts.length - 1) % opts.length;
    if (e.down || e.right) DLG.foc = (DLG.foc + 1) % opts.length;
    [...opts].forEach((b, i) => b.classList.toggle('sel', i === DLG.foc));
    if (e.ok || In.actionE) pickChoice(DLG.foc);
    return;
  }
  if (e.ok || In.actionE || In.shootE) advance();
}
export function initDialog() { $('dialog').addEventListener('click', () => { if (!$('dlgOpts').children.length) advance(); }); }

// ---------------------------------------------------------------- HUD
const hud = { cv: null, g: null, w: 0, h: 0, dpr: 1, map: null };
export function initHud() {
  hud.cv = $('hud'); hud.g = hud.cv.getContext('2d');
  resizeHud();
  buildMap();
}
export function resizeHud() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  hud.dpr = dpr; hud.w = window.innerWidth; hud.h = window.innerHeight;
  hud.cv.width = Math.round(hud.w * dpr); hud.cv.height = Math.round(hud.h * dpr);
}
// the whole city as a small picture for the minimap: 1px = 1 world unit
const MAPX = 2 * (HALFX + 30), MAPZ = 2 * (HALFZ + 30);
function buildMap() {
  const c = document.createElement('canvas'); c.width = MAPX; c.height = MAPZ;
  const g = c.getContext('2d');
  g.fillStyle = '#1a1c22'; g.fillRect(0, 0, MAPX, MAPZ);
  const ox = HALFX + 30, oz = HALFZ + 30;
  g.fillStyle = '#1e3a5a'; g.fillRect(0, 0, roadX(0) + ox - ROAD / 2 - 2, MAPZ);   // the bay
  g.fillStyle = '#4a4c54';
  for (let i = 0; i <= NBX; i++) { const r = roadX(i) + ox; g.fillRect(r - ROAD / 2, 23, ROAD, MAPZ - 46); }
  for (let j = 0; j <= NBZ; j++) { const r = roadZ(j) + oz; g.fillRect(23, r - ROAD / 2, MAPX - 46, ROAD); }
  const COL = { park: '#2a4a26', golf: '#2a4a26', down: '#2a2e3a', flats: '#33292a', docks: '#2e3030', hills: '#2a3a26' };
  for (let bx = 0; bx < NBX; bx++) for (let bz = 0; bz < NBZ; bz++) {
    const x = blkMinX(bx) + ox, z = blkMinZ(bz) + oz, k = CITY.blockKind[bx][bz];
    g.fillStyle = COL[k] || COL[bx < CORE0 ? 'docks' : bx > CORE1 ? 'hills' : bz < 3 ? 'down' : 'flats']; g.fillRect(x, z, BLK, BLK);
  }
  g.fillStyle = '#5a5e6a';
  for (const c2 of CITY.cols) { if (Math.abs(c2.x0) > HALFX + 10 || Math.abs(c2.z0) > HALFZ + 10) continue; g.fillRect(c2.x0 + ox, c2.z0 + oz, c2.x1 - c2.x0, c2.z1 - c2.z0); }
  hud.map = c; hud.mapOX = ox; hud.mapOZ = oz;
}
const keyName = () => G.dev === 'touch' ? 'ACTION' : G.dev === 'pad' ? 'CROSS' : 'E';
const v3 = new THREE.Vector3();
function project(x, y, z) { v3.set(x, y, z).project(R.camera); return { x: (v3.x + 1) / 2 * hud.w, y: (1 - v3.y) / 2 * hud.h, ok: v3.z < 1 }; }
function txt(g, s, x, y, size, col, align = 'left', shadow = true) {
  g.font = size + 'px "Press Start 2P", monospace'; g.textAlign = align; g.textBaseline = 'top';
  if (shadow) { g.fillStyle = 'rgba(0,0,0,.85)'; g.fillText(s, x + size * 0.18, y + size * 0.18); }
  g.fillStyle = col; g.fillText(s, x, y);
}
function wrapLines(g, s, maxW) { const words = s.split(' '), out = []; let l = ''; for (const w of words) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > maxW && l) { out.push(l); l = w; } else l = t; } if (l) out.push(l); return out; }
export function drawHud(dt) {
  const g = hud.g, W = hud.w, H = hud.h;
  g.setTransform(hud.dpr, 0, 0, hud.dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  if (!G.player || G.mode === 'title' || G.mode === 'creator' || G.mode === 'boot') { drawFade(g, W, H, dt); return; }
  const touch = G.dev === 'touch';
  const S = touch ? Math.max(0.82, Math.min(W / 1280, H / 720) * 1.15) : Math.max(0.62, Math.min(W / 1280, H / 720));   // bigger on phones
  const pl = G.player;
  // hurt vignette
  if (pl.hurtT > 0 || pl.hp < 30) { const k = Math.max(pl.hurtT * 2, pl.hp < 30 ? 0.25 + Math.sin(G.t * 6) * 0.1 : 0); const r = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8); r.addColorStop(0, 'rgba(160,0,0,0)'); r.addColorStop(1, 'rgba(160,0,0,' + Math.min(0.6, k) + ')'); g.fillStyle = r; g.fillRect(0, 0, W, H); }
  if (G.mode === 'safe') { drawFade(g, W, H, dt); return; }
  // ---- what each place is, floating over its door (crisp: drawn on the HUD, not in the 3D scene)
  if (!G.inside) drawDoorTags(g, S);
  // ---- minimap (top left)
  const mr = 78 * S, mx = 14 * S + mr, my = 14 * S + mr;
  drawMinimap(g, mx, my, mr);
  // ---- top right: cash, stars, health, weapon
  const rx = W - (touch ? 72 : 20 * S);   // leave room for the pause paw on phones
  let y = 14 * S;
  txt(g, fmt$(G.save.cash), rx, y, 22 * S, '#7dff8a', 'right'); y += 32 * S;
  const lvl = heatLevel(), flashOn = HEAT.starFlash > 0 && Math.floor(G.t * 8) % 2;
  for (let i = 0; i < 5; i++) {
    const sx = rx - (4 - i) * 26 * S - 22 * S;
    star(g, sx + 11 * S, y + 11 * S, 11 * S, i < lvl ? (flashOn ? '#ffffff' : (HEAT.seen ? '#ffd23a' : '#c8a030')) : 'rgba(255,255,255,.16)', i < lvl && !HEAT.seen && Math.floor(G.t * 3) % 2);
  }
  y += 30 * S;
  // health + armor
  const bw = 150 * S, bh = 10 * S;
  bar(g, rx - bw, y, bw, bh, pl.hp / 100, pl.hp < 30 ? '#ff3a3a' : '#e84a4a'); y += bh + 5 * S;
  if (pl.armor > 0) { bar(g, rx - bw, y, bw, bh * 0.7, pl.armor / 100, '#4a9aff'); y += bh * 0.7 + 5 * S; }
  // level + XP, then Street Cred (always on screen)
  const sv = G.save;
  txt(g, 'LV ' + sv.level + ' ' + rankName(), rx, y + 2 * S, 10 * S, '#c8cce0', 'right'); y += 15 * S;
  bar(g, rx - bw, y, bw, 4 * S, sv.xp / xpFor(sv.level), '#c8a8ff'); y += 4 * S + 8 * S;
  const cb = credBand();
  txt(g, 'STREET CRED: ' + cb.name, rx, y, 10 * S, cb.col, 'right'); y += 15 * S;
  credBar(g, rx - bw, y, bw, bh, sv.cred / 100, cb.col); y += bh + 7 * S;
  const wk = pl.weapon, a = ammo(wk);
  txt(g, (G.save.silencer && (wk === 'pistol' || wk === 'smg') ? 'SILENCED ' : '') + WEAPONS[wk].name + (wk === 'fists' ? '' : '  ' + a), rx, y + 4 * S, 14 * S, '#e8e8e8', 'right'); y += 26 * S;
  if ((G.save.arsenal || []).length) { txt(g, 'HOT GUNS ' + G.save.arsenal.length + '/10', rx, y, 10 * S, '#ffd23a', 'right'); y += 18 * S; }
  if (G.save.product.weed + G.save.product.pills > 0) { txt(g, 'WEED ' + G.save.product.weed + '  PILLS ' + G.save.product.pills, rx, y, 10 * S, '#a8e0a0', 'right'); y += 18 * S; }
  if (G.hud.carHp != null) { txt(g, 'CAR CONDITION', rx, y + 2 * S, 10 * S, '#ffd23a', 'right'); y += 16 * S; bar(g, rx - bw, y, bw, bh, G.hud.carHp, G.hud.carHp < 0.55 ? '#ff6a1a' : '#ffd23a'); y += bh + 6 * S; }
  // ---- objective (top centre)
  if (G.hud.objective) {
    g.font = 14 * S + 'px "Press Start 2P"'; const lines = wrapLines(g, G.hud.objective, W * 0.42);
    const ow = Math.max(...lines.map(l => g.measureText(l).width)) + 30 * S;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(W / 2 - ow / 2, 12 * S, ow, (lines.length * 22 + 14) * S);
    lines.forEach((l, i) => txt(g, l, W / 2, (20 + i * 22) * S, 14 * S, '#ffd23a', 'center'));
  }
  // area banner
  if (G.hud.areaT > 0) { G.hud.areaT -= dt; const al = Math.min(1, G.hud.areaT); g.globalAlpha = al; txt(g, G.hud.area, W / 2, H * 0.2, 26 * S, '#ffffff', 'center'); g.globalAlpha = 1; }
  // ---- toasts
  let ty = H * 0.27;
  for (let i = G.hud.toast.length - 1; i >= 0; i--) { const t = G.hud.toast[i]; t.t -= dt; if (t.t <= 0) { G.hud.toast.splice(i, 1); continue; } }
  for (const t of G.hud.toast) { g.globalAlpha = Math.min(1, t.t * 2); txt(g, t.msg, W / 2, ty, 15 * S, t.col, 'center'); ty += 24 * S; }
  g.globalAlpha = 1;
  // ---- reticle + target bracket
  if (!pl.car && !pl.dead) {
    const armed = !['fists', 'bottle'].includes(pl.weapon);
    if (G.dev === 'key' && armed) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; const cx = W / 2, cy = H / 2; g.beginPath(); g.moveTo(cx - 9, cy); g.lineTo(cx - 3, cy); g.moveTo(cx + 3, cy); g.lineTo(cx + 9, cy); g.moveTo(cx, cy - 9); g.lineTo(cx, cy - 3); g.moveTo(cx, cy + 3); g.lineTo(cx, cy + 9); g.stroke(); }
  }
  if (pl.target && !pl.target.dead) {
    const p = project(pl.target.x, 1.05, pl.target.z);
    if (p.ok) { const s = 18 * S; g.strokeStyle = pl.target.kind === 'ped' ? '#ffffff' : '#ff3a3a'; g.lineWidth = 3; brackets(g, p.x, p.y, s); }
  }
  // ---- progress + meters
  if (G.hud.progress) {
    const pw = 360 * S, ph = 16 * S, px = W / 2 - pw / 2, py = H * 0.64;
    txt(g, G.hud.progress.label, W / 2, py - 26 * S, 13 * S, '#ffffff', 'center');
    bar(g, px, py, pw, ph, clamp(G.hud.progress.k, 0, 1), '#7dff8a');
  }
  if (G.hud.meter) drawMeter(g, W, H, S);
  // ---- prompt (bottom centre)
  if (G.hud.prompt && !G.frozen && G.mode === 'play') {
    const s = (touch ? '' : '[' + keyName() + '] ') + G.hud.prompt;
    g.font = 14 * S + 'px "Press Start 2P"'; const w = g.measureText(s).width + 30 * S;
    if (touch) {   // phones: under the minimap, out of the way of the thumbs and the car
      const px = 14 * S, py = 2 * mr + 30 * S;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(px - 6 * S, py - 10 * S, w, 34 * S);
      txt(g, s, px + 9 * S, py, 14 * S, '#ffd23a', 'left');
    } else {
      const py = H - 70 * S;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(W / 2 - w / 2, py - 10 * S, w, 34 * S);
      txt(g, s, W / 2, py, 14 * S, '#ffffff', 'center');
    }
  }
  drawFade(g, W, H, dt);
}
function drawFade(g, W, H, dt) {
  G.hud.fadeV = G.hud.fadeV || 0;
  const want = G.hud.fade || 0; G.hud.fadeV += (want - G.hud.fadeV) * Math.min(1, dt * 3);
  if (G.hud.fadeV > 0.01) { g.fillStyle = 'rgba(0,0,0,' + G.hud.fadeV + ')'; g.fillRect(0, 0, W, H); }
}
// Street Cred scale: CROSSED OVER on the left, SOLID on the right, with band ticks
function credBar(g, x, y, w, h, k, col) {
  bar(g, x, y, w, h, k, col);
  g.fillStyle = 'rgba(0,0,0,.7)'; for (const t of [0.25, 0.5, 0.8]) g.fillRect(x + w * t - 1, y, 2, h);
}
function bar(g, x, y, w, h, k, col) { g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x - 2, y - 2, w + 4, h + 4); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, w, h); g.fillStyle = col; g.fillRect(x, y, w * clamp(k, 0, 1), h); }
function star(g, cx, cy, r, col, blink) {
  g.fillStyle = 'rgba(0,0,0,.7)'; starPath(g, cx + 2, cy + 2, r); g.fill();
  g.fillStyle = blink ? 'rgba(255,255,255,.35)' : col; starPath(g, cx, cy, r); g.fill();
}
function starPath(g, cx, cy, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); }
function brackets(g, x, y, s) { g.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + sx * s, y + sy * s * 0.5); g.lineTo(x + sx * s, y + sy * s * 1.4); g.lineTo(x + sx * s * 0.5, y + sy * s * 1.4); } g.stroke(); }
function drawMeter(g, W, H, S) {
  const m = G.hud.meter, mw = 420 * S, mh = 26 * S, x = W / 2 - mw / 2, y = H * 0.6;
  txt(g, m.label, W / 2, y - 32 * S, 13 * S, '#ffffff', 'center');
  g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(x - 4, y - 4, mw + 8, mh + 8);
  g.fillStyle = '#2a2a34'; g.fillRect(x, y, mw, mh);
  g.fillStyle = m.col; g.fillRect(x + mw * m.zone[0], y, mw * (m.zone[1] - m.zone[0]), mh);
  g.fillStyle = '#ffffff'; g.fillRect(x + mw * m.pos - 3 * S, y - 6 * S, 6 * S, mh + 12 * S);
  for (let i = 0; i < m.need; i++) { g.fillStyle = i < m.hits ? m.col : 'rgba(255,255,255,.2)'; g.fillRect(W / 2 - (m.need * 26 * S) / 2 + i * 26 * S, y + mh + 14 * S, 18 * S, 10 * S); }
}
function drawMinimap(g, cx, cy, r) {
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z;
  if (G.inside) {   // no map indoors
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = 'rgba(10,11,16,.85)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.stroke();
    txt(g, 'INSIDE', cx, cy - 16, Math.max(9, r / 7), '#ffd23a', 'center'); txt(g, G.inside.rm.name, cx, cy + 4, Math.max(7, r / 10), '#c8cce0', 'center');
    return;
  }
  const zoom = r / 70;   // 70 world units to the edge
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#0a0b10'; g.fill(); g.clip();
  // camera forward points up: screen = [[-cos y, sin y], [-sin y, -cos y]] * (world - player)
  const cy0 = Math.cos(G.camYaw), sy0 = Math.sin(G.camYaw);
  g.translate(cx, cy); g.transform(-cy0 * zoom, -sy0 * zoom, sy0 * zoom, -cy0 * zoom, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(hud.map, -px - hud.mapOX, -pz - hud.mapOZ);
  g.restore();
  // things on the map
  const toMap = (x, z) => { const dx = x - px, dz = z - pz; return [(-cy0 * dx + sy0 * dz) * zoom, (-sy0 * dx - cy0 * dz) * zoom]; };
  const dot = (x, z, col, size, clampEdge) => { let [mx, mz] = toMap(x, z); const d = Math.hypot(mx, mz); if (d > r - size) { if (!clampEdge) return; mx *= (r - size) / d; mz *= (r - size) / d; } g.fillStyle = col; g.fillRect(cx + mx - size / 2, cy + mz - size / 2, size, size); };
  const sz = r / 70;
  // places: lettered icons (home is pinned to the edge so you can always find it)
  const isz = Math.max(10, r / 6.5);
  for (const m of mapPlaces()) {
    let [mx, mz] = toMap(m.P.x, m.P.z); const d = Math.hypot(mx, mz);
    if (d > r - isz * 0.7) { if (!m.big) continue; mx *= (r - isz * 0.7) / d; mz *= (r - isz * 0.7) / d; }
    drawIcon(g, cx + mx, cy + mz, isz, m);
  }
  for (const b of CITY.buyers) if (b.p && b.p.kind === 'buyer' && (G.save.product.weed + G.save.product.pills > 0)) dot(b.x, b.z, '#a8e0a0', 5);
  for (const c of G.cars) if (c.responder && !c.dead && !c.leaving) dot(c.x, c.z, Math.floor(G.t * 6) % 2 ? '#ff2a2a' : '#3a6aff', 6);
  for (const p of G.peds) if (!p.dead && !p.car && (p.kind === 'cop' || p.kind === 'rival' || p.kind === 'gang')) dot(p.x, p.z, p.kind === 'gang' ? '#ff8a2a' : '#6a9aff', 4);
  for (const k of G.markers) dot(k.x, k.z, Math.floor(G.t * 3) % 2 ? '#ffd23a' : '#ffffff', 9, true);
  void sz;
  // player arrow
  const pa = (pl.car ? pl.car.a : pl.a) - G.camYaw;
  g.save(); g.translate(cx, cy); g.rotate(-pa); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.restore();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  void angWrap;
}
void blockAt;

function drawDoorTags(g, S) {
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z;
  for (const m of mapPlaces()) {
    const P = m.P, door = P.door || P, d = Math.hypot(door.x - px, door.z - pz);
    if (d > 50 || d < 1.2) continue;
    const p = project(door.x + Math.sin(P.a || 0) * 0.6, m.low ? 2.9 : 6.2, door.z + Math.cos(P.a || 0) * 0.6); if (!p.ok) continue;
    const k = clamp(1.25 - d / 60, 0.45, 1) * S, a = clamp((50 - d) / 10, 0, 1) * (rayHit(px, pz, door.x + Math.sin(P.a || 0) * 1.2, door.z + Math.cos(P.a || 0) * 1.2, 1.5) < 0.98 ? 0.3 : 1);
    g.globalAlpha = a;
    drawIcon(g, p.x, p.y - 30 * k, 30 * k, m);
    txt(g, m.label, p.x, p.y - 8 * k, 12 * k, '#ffffff', 'center');
    if (m.sub) txt(g, m.sub, p.x, p.y + 10 * k, 9 * k, m.fill === MC.off ? '#a0a0a8' : m.edge && m.sub.includes('ROB') ? '#ffb0b0' : m.fill, 'center');
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- the phone map: the whole city, north up
export function drawBigMap(cv) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, k = W / hud.map.width;
  const P = (x, z) => [(x + hud.mapOX) * k, (z + hud.mapOZ) * k];
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#0a0b10'; g.fillRect(0, 0, W, H);
  g.drawImage(hud.map, 0, 0, W, hud.map.height * k);
  // neighborhood names
  g.font = '16px "Press Start 2P", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.4)';
  const mid = (a, b) => (P(roadX(a), 0)[0] + P(roadX(b), 0)[0]) / 2;
  g.fillText(NAMES.downtown, mid(CORE0, CORE1 + 1), 14); g.fillText(NAMES.flats, mid(CORE0, CORE1 + 1), hud.map.height * k - 14);
  g.fillText(NAMES.docks, mid(0, CORE0), 14); g.fillText(NAMES.hills, mid(CORE1 + 1, NBX), 14);
  // corner buyers (when you have product)
  if (G.save.product.weed + G.save.product.pills > 0) for (const b of CITY.buyers) { const [x, y] = P(b.x, b.z); g.fillStyle = '#a8e0a0'; g.fillRect(x - 5, y - 5, 10, 10); }
  for (const m of mapPlaces()) { const [x, y] = P(m.P.x, m.P.z); drawIcon(g, x, y, m.big ? 48 : 40, m); }
  for (const mk of G.markers) { const [x, y] = P(mk.x, mk.z); g.strokeStyle = '#ffd23a'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#ffd23a'; g.fillRect(x - 5, y - 5, 10, 10); }
  // you
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z, a = pl.car ? pl.car.a : pl.a, [x, y] = P(px, pz);
  g.save(); g.translate(x, y); g.rotate(Math.PI - a); g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -16); g.lineTo(12, 12); g.lineTo(0, 6); g.lineTo(-12, 12); g.closePath(); g.stroke(); g.fill(); g.restore();
  void MC;
}
