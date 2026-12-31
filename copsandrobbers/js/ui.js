// Screens (title, creator, safe house, shops, pause, results), dialogue boxes with portraits,
// menu navigation (keyboard / controller / touch) and the in-game HUD.
import { THREE, R } from './gfx.js';
import { CITY, blockAt, rayHit } from './city.js';
import { hpMax, G, $, clamp, fmt$, angWrap } from './state.js';
import { In, takeMenu } from './input.js';
import { Snd } from './audio.js';
import { NAMES, NBX, NBZ, BLK, ROAD, roadX, roadZ, blkMinX, blkMinZ, HALFX, HALFZ, WEAPONS, CORE0, CORE1 } from './config.js';
import { heatLevel, HEAT } from './world.js';
import { ammo } from './play.js';
import { rankName, credBand, carrying } from './economy.js';
import { xpFor, PRODUCT } from './config.js';
import { mapPlaces, drawIcon, MC } from './marks.js';

// ---------------------------------------------------------------- screens + menus
const UI = { stack: [], menus: {} };
export function show(id) { document.querySelectorAll('#stage .screen').forEach(s => s.classList.toggle('on', s.id === id)); UI.cur = id; }
export function hideScreens() { document.querySelectorAll('#stage .screen').forEach(s => s.classList.remove('on')); UI.cur = null; }
export const curScreen = () => UI.cur;
// the focused item of a menu (the creator camera zooms to it) and its focus index
export const focItem = id => { const m = UI.menus[id]; return m ? m.items[m.foc] : null; };
export const focOf = id => { const m = UI.menus[id]; return m ? m.foc : 0; };
// screens with more than one menu (the market): which menu is active and how they connect (l/r/u/d)
const LINKS = {}, ACT = {};
export function setLinks(scr, links, first) { if (!links) { delete LINKS[scr]; delete ACT[scr]; return; } LINKS[scr] = links; if (!ACT[scr] || !links[ACT[scr]]) ACT[scr] = first; markActive(scr); }
function markActive(scr) { const L = LINKS[scr]; if (!L) return; for (const id in L) { const m = UI.menus[id]; if (m) { m.inactive = id !== ACT[scr]; paint(id); } } }
// items: { label, sub, action, left, right, cls, dis, value }
// menus that lay out as a grid of cards: always 2 columns (Elijah, Dec 30 2026)
const GRID = { listMenu: 2, safeMenu: 2 };
const WIDE = /^(BACK|CLOSE|DONE|RESUME|FORGET IT)$/;
export function menu(id, items, opt = {}) {
  const el = $(id); el.innerHTML = '';
  const m = UI.menus[id] = { el, items, foc: 0, back: opt.back || null, born: performance.now(), cols: 1 };
  const max = opt.one ? 0 : GRID[id] || 0, rows = items.filter(it => !it.left).length;
  if (max > 1 && rows >= 3) {
    const cols = 2;
    m.cols = cols; el.classList.add('grid'); el.style.setProperty('--cols', cols);
  } else { el.classList.remove('grid'); el.style.removeProperty('--cols'); }
  items.forEach((it, i) => {
    const b = document.createElement('button');
    const lab0 = typeof it.label === 'function' ? '' : it.label;
    b.className = 'btn' + (it.cls ? ' ' + it.cls : '') + (it.dis ? ' dis' : '') + (it.left ? ' row' : '') + (m.cols > 1 && it.wide !== false && (it.wide || it.left || WIDE.test(lab0)) ? ' wide' : '');
    b.dataset.i = i;
    paintItem(b, it);
    b.addEventListener('click', e => {
      e.preventDefault(); Snd.unlock();
      if (e.target.closest && e.target.closest('.noclick')) return;   // the mix slider handles its own taps and drags
      if (performance.now() - (G.tapT || 0) < 500) return;   // a tap on an in-game button that opened this menu must not also press a button in it (phone ghost tap)
      if (it.left && e.target.dataset.arrow) { m.foc = i; (e.target.dataset.arrow === 'l' ? it.left : it.right)(); Snd.sfx('select'); refresh(id); return; }
      if (it.dis) { Snd.sfx('deny'); return; }
      m.foc = i; Snd.sfx('select'); it.action && it.action(); if (it.left && !it.action) { it.right(); refresh(id); }
    });
    b.addEventListener('mouseenter', () => { if (G.dev === 'key') { m.foc = i; if (LINKS[UI.cur] && LINKS[UI.cur][id]) { ACT[UI.cur] = id; markActive(UI.cur); } paint(id); } });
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
  else {
    // "NAME  $1,234" -> the price gets its own chip on the card
    const pm = /^(.*?)\s{2,}([+-]?\$[\d,]+(?:\/HR)?)$/.exec(String(lab));
    const top = pm ? '<span class="top"><span class="lab">' + pm[1] + '</span><span class="price' + (pm[2][0] === '-' ? ' neg' : '') + '">' + pm[2] + '</span></span>' : '<span class="lab">' + lab + '</span>';
    b.innerHTML = top + (sub ? '<small>' + sub + '</small>' : '');
  }
}
export function refresh(id) { const m = UI.menus[id]; if (!m) return; [...m.el.children].forEach((b, i) => { const it = m.items[i]; paintItem(b, it); b.classList.toggle('dis', !!it.dis); }); paint(id); }
function paint(id) { const m = UI.menus[id]; if (!m) return; [...m.el.children].forEach((b, i) => b.classList.toggle('sel', i === m.foc && !m.inactive && G.dev !== 'touch')); const b = m.el.children[m.foc]; if (b && b.scrollIntoView && G.dev !== 'touch' && !m.inactive) b.scrollIntoView({ block: 'nearest' }); }
// keyboard / controller navigation of the visible screen's first menu (or the dialog)
export function navMenus() {
  const e = takeMenu();
  if (DLG.on) { dialogNav(e); return; }
  if (!UI.cur) return;
  const scr = $(UI.cur); if (!scr) return;
  const L = LINKS[UI.cur];
  const mEl = L && ACT[UI.cur] ? $(ACT[UI.cur]) : [...scr.querySelectorAll('.menu')].find(x => x.style.display !== 'none' && x.children.length); if (!mEl) return;   // first visible menu (skips the hidden tab row)
  const m = UI.menus[mEl.id]; if (!m || !m.items.length) return;
  // hop to a neighbouring menu (market columns)
  const hop = dir => {
    const to = L && L[mEl.id] && L[mEl.id][dir], tm = to && UI.menus[to]; if (!tm || !tm.items.length) return false;
    let f = tm.el.classList.contains('tabs') ? tm.foc : Math.min(dir === 'u' ? tm.items.length - 1 : dir === 'd' ? 0 : m.foc, tm.items.length - 1);
    const en = tm.items.map((x, i) => x.dis ? -1 : i).filter(i => i >= 0);
    if (en.length && tm.items[f].dis) f = en.reduce((a, i) => Math.abs(i - f) < Math.abs(a - f) ? i : a, en[0]);
    tm.foc = f;
    ACT[UI.cur] = to; markActive(UI.cur); Snd.sfx('click'); return true;
  };
  // a tab row (DRUGS | GUNS + AMMO): left/right move along it, down drops into the list, up does nothing
  if (mEl.classList.contains('tabs')) {
    if (e.left || e.right) { const n2 = m.items.length; m.foc = (m.foc + (e.left ? -1 : 1) + n2) % n2; Snd.sfx('click'); paint(mEl.id); }
    if (e.down && L) hop('d');
    if (e.ok) { const it = m.items[m.foc]; if (it && it.action) { Snd.sfx('select'); it.action(); } }
    if (e.back && m.back) m.back();
    return;
  }
  if (L) {
    const edge = dir => {   // in a grid, only the outer column hops to the next menu
      if ((m.cols || 1) < 2) return true;
      const R = [...mEl.children].map(b => b.getBoundingClientRect()), c = R[m.foc]; if (!c) return true;
      return !R.some((r, i) => i !== m.foc && !m.items[i].dis && Math.abs(r.top - c.top) < 4 && (dir === 'l' ? r.left < c.left - 4 : r.left > c.left + 4));
    };
    if (e.left && edge('l') && hop('l')) return; if (e.right && edge('r') && hop('r')) return;
    // nothing enabled above / below this card (by position on screen, so it works for grids too)
    const none = dir => { const R = [...mEl.children].map(b => b.getBoundingClientRect()), c = R[m.foc]; if (!c) return true; return !R.some((r, i) => i !== m.foc && !m.items[i].dis && (dir === 'd' ? r.top > c.top + 4 : r.top < c.top - 4)); };
    if (e.down && none('d') && hop('d')) return;
    if (e.up && none('u') && hop('u')) return;
  }
  const n = m.items.length, cols = m.cols || 1;
  const go = i => { if (i !== m.foc) { m.foc = i; Snd.sfx('click'); paint(mEl.id); } };
  const step = d => { let i = m.foc; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!m.items[i].dis) break; } go(i); };
  // grids: up/down move a row, left/right move a card
  const vstep = d => {
    if (cols < 2) { step(d); return; }
    // move to the nearest card in the next row up/down, by where the cards really are (wide cards span a row)
    const bs = [...mEl.children], R = bs.map(b => b.getBoundingClientRect()), cur = R[m.foc];
    if (!cur) { step(d); return; }
    const cx = cur.left + cur.width / 2;
    let rows = R.map((r, i) => ({ r, i })).filter(o => !m.items[o.i].dis && (d > 0 ? o.r.top > cur.top + 4 : o.r.top < cur.top - 4));
    if (!rows.length) rows = R.map((r, i) => ({ r, i })).filter(o => !m.items[o.i].dis && (d > 0 ? o.r.top < cur.top - 4 : o.r.top > cur.top + 4)), rows = rows.length ? rows : [];   // wrap around
    if (!rows.length) return;
    const ty = d > 0 ? Math.min(...rows.map(o => o.r.top)) : Math.max(...rows.map(o => o.r.top));
    const pickRow = rows.filter(o => Math.abs(o.r.top - ty) < 4);
    const best = pickRow.reduce((a, o) => Math.abs(o.r.left + o.r.width / 2 - cx) < Math.abs(a.r.left + a.r.width / 2 - cx) ? o : a);
    go(best.i);
  };
  if (e.up) vstep(-1); if (e.down) vstep(1);
  const it = m.items[m.foc];
  if (it && it.left && (e.left || e.right)) { (e.left ? it.left : it.right)(); Snd.sfx('select'); refresh(mEl.id); }
  else if (cols > 1 && (e.left || e.right)) step(e.left ? -1 : 1);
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
// HUD text: a clean condensed font. Sizes are the old pixel-font sizes; the 1.3 keeps the same cap height.
export const HUD_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
function setFont(g, size, w = 700) { g.font = w + ' ' + (size * 1.3) + 'px ' + HUD_FONT; }
function txt(g, s, x, y, size, col, align = 'left', shadow = true, w = 700, base = 'top') {
  setFont(g, size, w); g.textAlign = align; g.textBaseline = base;
  if (shadow) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.32); g.strokeStyle = 'rgba(0,0,0,.78)'; g.strokeText(s, x, y); }
  g.fillStyle = col; g.fillText(s, x, y);
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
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
  // ---- minimap (top left): tap it for the full map
  const mr = 78 * S, mx = 14 * S + mr, my = 14 * S + mr;
  drawMinimap(g, mx, my, mr);
  G.hud.mapHit = { x: mx, y: my, r: mr };
  // the time, under the map
  if (G.clockText && G.save) { const h = G.save.clock || 0, nite = h >= 20 || h < 5; txt(g, G.clockText(), mx, my + mr + 16 * S, 15 * S, nite ? '#9aaad8' : '#ffffff', 'center', true, 800); }
  // ---- right column: cash / stash, heat badges, health, armor, level, cred, car
  const rx = W - (touch ? 72 : 20 * S);   // leave room for the pause paw on phones
  const bw = 150 * S, bh = 10 * S, sv = G.save;
  let y = 12 * S;
  const base = y + 22 * S, stashS = '/ ' + fmt$(sv.stash);
  setFont(g, 13 * S, 600); const sw = g.measureText(stashS).width;
  txt(g, stashS, rx, base, 13 * S, '#8fbf98', 'right', true, 600, 'alphabetic');
  txt(g, fmt$(sv.cash), rx - sw - 6 * S, base, 21 * S, '#7dff8a', 'right', true, 800, 'alphabetic');
  y += 32 * S;
  const lvl = heatLevel(), flashOn = HEAT.starFlash > 0 && Math.floor(G.t * 8) % 2;
  for (let i = 0; i < 5; i++) {
    const cx = rx - (4 - i) * 26 * S - 11 * S, on = i < lvl;
    const col = !on ? null : flashOn ? '#ffffff' : HEAT.seen ? ((Math.floor(G.t * 4) + i) % 2 ? '#ff3a48' : '#3a7aff') : '#ffd23a';
    badge(g, cx, y + 12 * S, 11 * S, col, on && !HEAT.seen ? 0.55 + 0.45 * Math.abs(Math.sin(G.t * 3)) : 1);
  }
  y += 32 * S;
  // [RIVAL] has you covered: no heat, no cops
  if (G.coverT > 0) { const t = Math.ceil(G.coverT); txt(g, NAMES.rival + ' HAS YOU COVERED ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), rx, y + 2 * S, 13 * S, t <= 5 && Math.floor(G.t * 4) % 2 ? '#ffffff' : '#ffd23a', 'right', true, 800); y += 30 * S; }
  bar(g, rx - bw, y, bw, bh, pl.hp / hpMax(), pl.hp < 30 ? '#ff3a3a' : '#e84a4a'); y += bh + 5 * S;
  if (pl.armor > 0) { bar(g, rx - bw, y, bw, bh * 0.7, pl.armor / 100, '#4a9aff'); y += bh * 0.7 + 5 * S; }
  txt(g, 'LV ' + sv.level + ' ' + rankName(), rx, y + 2 * S, 10 * S, '#c8cce0', 'right'); y += 17 * S;
  bar(g, rx - bw, y, bw, 4 * S, sv.xp / xpFor(sv.level), '#c8a8ff'); y += 4 * S + 8 * S;
  const cb = credBand();
  txt(g, 'STREET CRED: ' + cb.name, rx, y, 10 * S, cb.col, 'right'); y += 16 * S;
  credBar(g, rx - bw, y, bw, bh, sv.cred / 100, cb.col); y += bh + 7 * S;
  if (G.hud.carHp != null) { txt(g, 'CAR CONDITION', rx, y + 2 * S, 10 * S, '#ffd23a', 'right'); y += 17 * S; bar(g, rx - bw, y, bw, bh, G.hud.carHp, G.hud.carHp < 0.55 ? '#ff6a1a' : '#ffd23a'); y += bh + 6 * S; }
  // ---- top bar: gun, hot guns, product on hand (between the minimap/phone button and the right column)
  const L = touch ? 170 * S + 12 + 48 + 10 : mx + mr + 16 * S, Rr = rx - bw - 16 * S, bx = (L + Rr) / 2;
  const wk = pl.weapon, a = ammo(wk), top = [];
  top.push([(sv.silencer && !sv.silOff && (wk === 'pistol' || wk === 'smg') ? 'SILENCED ' : '') + WEAPONS[wk].name + (wk === 'fists' ? '' : '  ' + a), '#ffffff']);
  if ((sv.arsenal || []).length) top.push(['HOT GUNS ' + sv.arsenal.length + '/10', '#ffd23a']);
  for (const [k, col] of [['weed', '#a8e0a0'], ['pills', '#d0b8ff'], ['coke', '#f4f4ff'], ['meth', '#9ae8ff']]) if (sv.product[k] > 0) top.push([PRODUCT[k].name + ' ' + sv.product[k] + PRODUCT[k].short, col]);
  let fs = 12 * S; const gap = 22 * S, pad = 14 * S;
  const meas = () => { setFont(g, fs); return top.reduce((t, it) => t + g.measureText(it[0]).width, 0) + gap * (top.length - 1) + pad * 2; };
  let tw = meas(); if (tw > Rr - L) { fs *= (Rr - L) / tw; tw = meas(); }
  const th = 26 * S, ty0 = 14 * S;
  g.fillStyle = 'rgba(8,10,20,.62)'; rrect(g, bx - tw / 2, ty0, tw, th, th / 2); g.fill();
  let tx = bx - tw / 2 + pad;
  top.forEach((it, i) => {
    if (i) { g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(tx - gap / 2, ty0 + th / 2, 1.6 * S, 0, Math.PI * 2); g.fill(); }
    txt(g, it[0], tx, ty0 + th / 2, fs, it[1], 'left', false, 700, 'middle'); setFont(g, fs); tx += g.measureText(it[0]).width + gap;
  });
  // ---- objective: centered just under the top bar
  let objBottom = ty0 + th;
  if (G.hud.objective) {
    setFont(g, 13 * S); const lines = wrapLines(g, G.hud.objective, Math.min(W * 0.42, Rr - L));
    const ow = Math.max(...lines.map(l => g.measureText(l).width)) + 30 * S, oy = ty0 + th + 8 * S, oh = (lines.length * 21 + 12) * S;
    g.fillStyle = 'rgba(0,0,0,.55)'; rrect(g, bx - ow / 2, oy, ow, oh, 8 * S); g.fill();
    lines.forEach((l, i) => txt(g, l, bx, oy + (6 + i * 21) * S, 13 * S, '#ffd23a', 'center'));
    objBottom = oy + oh;
  }
  // a big DONE / MISSED banner under the objective (street opportunities)
  const bn = G.hud.banner;
  if (bn && bn.t > 0 && G.mode === 'play' && !(G.inside && G.inside.home)) {   // waits while you're home / in a menu, so you always see it when you come back out
    bn.t -= dt; g.globalAlpha = Math.min(1, bn.t);
    if (bn.big) {
      // big and centered: OPPORTUNITY COMPLETE / the payout / a line under it
      bn.age = (bn.age || 0) + dt; const pop = 1 + 0.25 * Math.max(0, 1 - bn.age * 5);
      const cy = H * 0.42, pw = Math.min(W * 0.62, 560 * S), ph = (bn.amt ? 150 : 104) * S;
      g.fillStyle = 'rgba(6,8,18,.78)'; rrect(g, W / 2 - pw / 2, cy - ph / 2, pw, ph, 18 * S); g.fill();
      g.strokeStyle = bn.col; g.lineWidth = 2 * S; rrect(g, W / 2 - pw / 2, cy - ph / 2, pw, ph, 18 * S); g.stroke();
      let y = cy - ph / 2 + 14 * S;
      txt(g, bn.text, W / 2, y, 20 * S * pop, bn.col, 'center', true, 800); y += 34 * S;
      if (bn.amt) { txt(g, bn.amt, W / 2, y, 36 * S * pop, '#ffffff', 'center', true, 800); y += 56 * S; }
      if (bn.sub) txt(g, bn.sub, W / 2, y, 12 * S, '#c8cce0', 'center', true, 600);
    } else {
      const by = objBottom + 14 * S;
      txt(g, bn.text, bx, by, 24 * S, bn.col, 'center', true, 800);
      txt(g, bn.sub, bx, by + 38 * S, 13 * S, '#ffffff', 'center');
      objBottom = by + 64 * S;
    }
    g.globalAlpha = 1;
  }
  // area banner
  if (G.hud.areaT > 0) { G.hud.areaT -= dt; const al = Math.min(1, G.hud.areaT); g.globalAlpha = al; txt(g, G.hud.area, W / 2, Math.max(H * 0.2, objBottom + 12 * S), 26 * S, '#ffffff', 'center'); g.globalAlpha = 1; }
  // ---- toasts
  let ty = Math.max(H * 0.27, objBottom + 14 * S);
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
    setFont(g, 14 * S); const w = g.measureText(s).width + 30 * S;
    if (touch) {   // phones: under the minimap, out of the way of the thumbs and the car
      const px = 14 * S, py = 2 * mr + 30 * S;
      g.fillStyle = 'rgba(0,0,0,.6)'; rrect(g, px - 6 * S, py - 10 * S, w, 36 * S, 10 * S); g.fill();
      txt(g, s, px + 9 * S, py + 8 * S, 14 * S, '#ffd23a', 'left', true, 700, 'middle');
    } else {
      const py = H - 70 * S;
      g.fillStyle = 'rgba(0,0,0,.6)'; rrect(g, W / 2 - w / 2, py - 10 * S, w, 36 * S, 10 * S); g.fill();
      txt(g, s, W / 2, py + 8 * S, 14 * S, '#ffffff', 'center', true, 700, 'middle');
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
function bar(g, x, y, w, h, k, col) { const r = h / 2; g.fillStyle = 'rgba(0,0,0,.6)'; rrect(g, x - 2, y - 2, w + 4, h + 4, r + 2); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; rrect(g, x, y, w, h, r); g.fill(); const f = w * clamp(k, 0, 1); if (f > 0.5) { g.fillStyle = col; rrect(g, x, y, Math.max(f, h), h, r); g.fill(); } }
// heat: a police badge (shield with a seal). col null = an empty slot
function badge(g, cx, cy, r, col, alpha) {
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = 'rgba(0,0,0,.65)'; shieldPath(g, cx + 1.5, cy + 1.5, r); g.fill();
  g.fillStyle = col || 'rgba(255,255,255,.14)'; shieldPath(g, cx, cy, r); g.fill();
  if (col) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(1, r * 0.16); g.beginPath(); g.arc(cx, cy - r * 0.05, r * 0.36, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}
function shieldPath(g, cx, cy, r) {
  g.beginPath(); g.moveTo(cx, cy - r);
  g.quadraticCurveTo(cx + r * 0.45, cy - r * 0.62, cx + r * 0.92, cy - r * 0.76);
  g.lineTo(cx + r * 0.92, cy - r * 0.05);
  g.quadraticCurveTo(cx + r * 0.85, cy + r * 0.62, cx, cy + r);
  g.quadraticCurveTo(cx - r * 0.85, cy + r * 0.62, cx - r * 0.92, cy - r * 0.05);
  g.lineTo(cx - r * 0.92, cy - r * 0.76);
  g.quadraticCurveTo(cx - r * 0.45, cy - r * 0.62, cx, cy - r);
  g.closePath();
}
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
  for (const b of CITY.buyers) if (b.p && b.p.kind === 'buyer' && carrying()) dot(b.x, b.z, '#a8e0a0', 5);
  for (const c of G.cars) if (c.responder && !c.dead && !c.leaving) dot(c.x, c.z, Math.floor(G.t * 6) % 2 ? '#ff2a2a' : '#3a6aff', 6);
  for (const p of G.peds) if (!p.dead && !p.car && (p.kind === 'cop' || p.kind === 'rival' || p.kind === 'gang')) dot(p.x, p.z, p.kind === 'gang' ? '#ff8a2a' : '#6a9aff', 4);
  for (const k of G.markers) dot(k.x, k.z, k.col === 0x3ae0ff ? (Math.floor(G.t * 3) % 2 ? '#3ae0ff' : '#ffffff') : Math.floor(G.t * 3) % 2 ? '#ffd23a' : '#ffffff', 9, true);
  if (G.pin) dot(G.pin.x, G.pin.z, '#ff4adf', 9, true);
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
  // job labels in the world (container numbers and the like): { x, z, y, label, col, r }
  for (const t of G.jobTags || []) {
    const d = Math.hypot(t.x - px, t.z - pz); if (d > (t.r || 25)) continue;
    const p = project(t.x, t.y || 3, t.z); if (!p.ok) continue;
    g.globalAlpha = clamp(((t.r || 25) - d) / 6, 0, 1);
    txt(g, t.label, p.x, p.y, 13 * S, t.col || '#ffffff', 'center');
    g.globalAlpha = 1;
  }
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
// full-map canvas pixel -> world (for dropping a marker)
export function bigMapToWorld(cv, px, py) { const k = cv.width / hud.map.width; return [px / k - hud.mapOX, py / k - hud.mapOZ]; }
export function drawBigMap(cv) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, k = W / hud.map.width;
  const P = (x, z) => [(x + hud.mapOX) * k, (z + hud.mapOZ) * k];
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#0a0b10'; g.fillRect(0, 0, W, H);
  g.drawImage(hud.map, 0, 0, W, hud.map.height * k);
  // neighborhood names
  g.font = '700 24px ' + HUD_FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.45)';
  const mid = (a, b) => (P(roadX(a), 0)[0] + P(roadX(b), 0)[0]) / 2;
  g.fillText(NAMES.downtown, mid(CORE0, CORE1 + 1), 14); g.fillText(NAMES.flats, mid(CORE0, CORE1 + 1), hud.map.height * k - 14);
  g.fillText(NAMES.docks, mid(0, CORE0), 14); g.fillText(NAMES.hills, mid(CORE1 + 1, NBX), 14);
  // corner buyers (when you have product)
  if (carrying()) for (const b of CITY.buyers) { const [x, y] = P(b.x, b.z); g.fillStyle = '#a8e0a0'; g.fillRect(x - 5, y - 5, 10, 10); }
  for (const m of mapPlaces()) { const [x, y] = P(m.P.x, m.P.z); drawIcon(g, x, y, m.big ? 48 : 40, m); }
  // job + opportunity markers: big pulsing pins on top of everything, with a label
  const pulse = 1 + Math.sin(performance.now() / 180) * 0.15;
  const pin = (x, y, col, label) => {
    g.save(); g.translate(x, y);
    g.fillStyle = col; g.globalAlpha = 0.25; g.beginPath(); g.arc(0, 0, 30 * pulse, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 18 * pulse, 0, Math.PI * 2); g.stroke();
    // the pin
    g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-6, -12, -16, -18, -16, -30); g.arc(0, -30, 16, Math.PI, 0); g.bezierCurveTo(16, -18, 6, -12, 0, 0); g.closePath(); g.stroke(); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.arc(0, -30, 6, 0, Math.PI * 2); g.fill();
    if (label) { g.font = '800 20px ' + HUD_FONT; g.textAlign = 'center'; g.textBaseline = 'bottom'; const w = g.measureText(label).width + 14; g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(-w / 2, -76, w, 26); g.fillStyle = col; g.fillText(label, 0, -52); }
    g.restore();
  };
  for (const mk of G.markers) { const opp = mk.col === 0x3ae0ff; const [x, y] = P(mk.x, mk.z); if (x < 0 || y < 0 || x > W || y > H) continue; pin(x, y, opp ? '#3ae0ff' : '#ffd23a', opp ? 'OPPORTUNITY' : 'JOB'); }
  if (G.pin) { const [x, y] = P(G.pin.x, G.pin.z); pin(x, y, '#ff4adf', 'MARKER'); }
  // the controller / keyboard cursor
  if (G.mapCur && G.dev !== 'touch') { const [x, y] = P(G.mapCur.x, G.mapCur.z); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.moveTo(x - 24, y); g.lineTo(x - 8, y); g.moveTo(x + 8, y); g.lineTo(x + 24, y); g.moveTo(x, y - 24); g.lineTo(x, y - 8); g.moveTo(x, y + 8); g.lineTo(x, y + 24); g.stroke(); }
  // you
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z, a = pl.car ? pl.car.a : pl.a, [x, y] = P(px, pz);
  g.save(); g.translate(x, y); g.rotate(Math.PI - a); g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -16); g.lineTo(12, 12); g.lineTo(0, 6); g.lineTo(-12, 12); g.closePath(); g.stroke(); g.fill(); g.restore();
  void MC;
}
