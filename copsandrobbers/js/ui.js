// Screens (title, creator, safe house, shops, pause, results), dialogue boxes with portraits,
// menu navigation (keyboard / controller / touch) and the in-game HUD.
import { THREE, R } from './gfx.js';
import { CITY, rayHit } from './city.js';
import { hpMax, G, $, clamp, fmt$, angWrap } from './state.js';
import { In, takeMenu } from './input.js';
import { Snd } from './audio.js';
import { NAMES, NBX, NBZ, BLK, ROAD, PITCH, roadX, roadZ, HALFX, HALFZ, WORLDX, WORLDZ, WEAPONS, isGun, MAP, HOOD_NAME, hoodOf, allSegs, isCorner, streetName, streetAt } from './config.js';
import { heatLevel, HEAT } from './world.js';
import { ammo } from './play.js';
import { rankName, credBand, carrying } from './economy.js';
import { xpFor, PRODUCT } from './config.js';
import { mapPlaces, drawIcon, blockInfo, KIND, MC } from './marks.js';

// ---------------------------------------------------------------- screens + menus
const UI = { stack: [], menus: {} };
export function show(id) { document.querySelectorAll('#stage .screen').forEach(s => s.classList.toggle('on', s.id === id)); UI.cur = id; $('mapFull').classList.toggle('on', id === 'mapScr'); }
export function hideScreens() { document.querySelectorAll('#stage .screen').forEach(s => s.classList.remove('on')); UI.cur = null; $('mapFull').classList.remove('on'); }
export const curScreen = () => UI.cur;
// the focused item of a menu (the creator camera zooms to it) and its focus index
export const focItem = id => { const m = UI.menus[id]; return m ? m.items[m.foc] : null; };
export const focOf = id => { const m = UI.menus[id]; return m ? m.foc : 0; };
// screens with more than one menu (the market): which menu is active and how they connect (l/r/u/d)
const LINKS = {}, ACT = {};
export function setLinks(scr, links, first) { if (!links) { delete LINKS[scr]; delete ACT[scr]; return; } LINKS[scr] = links; if (!ACT[scr] || !links[ACT[scr]]) ACT[scr] = first; markActive(scr); }
function markActive(scr) { const L = LINKS[scr]; if (!L) return; for (const id in L) { const m = UI.menus[id]; if (m) { m.inactive = id !== ACT[scr]; paint(id); } } }
// items: { label, sub, action, left, right, cls, dis, info, value }   info = a row you only read: the cursor stops on it, pressing it does nothing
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
    b.className = 'btn' + (it.cls ? ' ' + it.cls : '') + (it.dis ? ' dis' : '') + (it.info ? ' info' : '') + (it.left ? ' row' : '') + (m.cols > 1 && it.wide !== false && (it.wide || it.left || WIDE.test(lab0)) ? ' wide' : '');
    b.dataset.i = i;
    paintItem(b, it);
    b.addEventListener('click', e => {
      e.preventDefault(); Snd.unlock();
      if (e.target.closest && e.target.closest('.noclick')) return;   // the mix slider handles its own taps and drags
      if (performance.now() - (G.tapT || 0) < 500) return;   // a tap on an in-game button that opened this menu must not also press a button in it (phone ghost tap)
      if (it.left && e.target.dataset.arrow) { m.foc = i; (e.target.dataset.arrow === 'l' ? it.left : it.right)(); Snd.sfx('select'); refresh(id); return; }
      if (it.dis) { Snd.sfx('deny'); return; }
      if (it.info) return;
      m.foc = i; Snd.sfx('select'); it.action && it.action(); if (it.left && !it.action) { it.right(); refresh(id); }
    });
    b.addEventListener('mouseenter', () => { if (G.dev === 'key') { m.foc = i; if (LINKS[UI.cur] && LINKS[UI.cur][id]) { ACT[UI.cur] = id; markActive(UI.cur); } paint(id); } });
    el.appendChild(b);
  });
  m.foc = Math.min(opt.foc || 0, items.length - 1);
  const f0 = m.foc;
  while (m.items[m.foc] && m.items[m.foc].dis && m.foc < items.length - 1) m.foc++;
  paint(id);
  if (f0 === 0 && m.foc > 0 && el.scrollTop > 0 && G.dev !== 'touch') { m.foc = 0; paint(id); el.scrollTop = 0; }   // the first thing you can press is off screen: start at the top of the list anyway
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
// greyed-out rows get skipped, unless one is scrolled out of view: then the cursor stops on it, so you can always read the whole list
function skips(m, i) {
  if (!m.items[i].dis) return false;
  const b = m.el.children[i], p = m.el; if (!b || p.scrollHeight <= p.clientHeight + 4) return true;
  const r = b.getBoundingClientRect(), q = p.getBoundingClientRect(); return r.top >= q.top - 4 && r.bottom <= q.bottom + 4;
}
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
    const none = dir => { const R = [...mEl.children].map(b => b.getBoundingClientRect()), c = R[m.foc]; if (!c) return true; return !R.some((r, i) => i !== m.foc && !skips(m, i) && (dir === 'd' ? r.top > c.top + 4 : r.top < c.top - 4)); };
    if (e.down && none('d') && hop('d')) return;
    if (e.up && none('u') && hop('u')) return;
  }
  const n = m.items.length, cols = m.cols || 1;
  const go = i => { if (i !== m.foc) { m.foc = i; Snd.sfx('click'); paint(mEl.id); } };
  const step = d => { let i = m.foc; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!skips(m, i)) break; } go(i); };
  // grids: up/down move a row, left/right move a card
  const vstep = d => {
    if (cols < 2) { step(d); return; }
    // move to the nearest card in the next row up/down, by where the cards really are (wide cards span a row)
    const bs = [...mEl.children], R = bs.map(b => b.getBoundingClientRect()), cur = R[m.foc];
    if (!cur) { step(d); return; }
    const cx = cur.left + cur.width / 2;
    let rows = R.map((r, i) => ({ r, i })).filter(o => !skips(m, o.i) && (d > 0 ? o.r.top > cur.top + 4 : o.r.top < cur.top - 4));
    if (!rows.length) rows = R.map((r, i) => ({ r, i })).filter(o => !skips(m, o.i) && (d > 0 ? o.r.top < cur.top - 4 : o.r.top > cur.top + 4)), rows = rows.length ? rows : [];   // wrap around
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
  if (e.ok && it && !it.info && performance.now() - m.born > 250) { if (it.dis) Snd.sfx('deny'); else { Snd.sfx('select'); if (it.action) it.action(); else if (it.right) { it.right(); refresh(mEl.id); } } }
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
const HOOD_COL = { flats: '#5a3c36', down: '#37405f', docks: '#1f6670', hills: '#35553a' };   // the full map + its key
const GREEN = '#3f6b35', ROCK = '#7a6444', WATER = '#24557f', ROADC = '#4a4e58', WALKC = '#b39a6b', MALLC = '#7a3f5c';
const shade = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const blockCol = B => B.fill === 'park' || B.fill === 'grove' || B.spot === 'golf' ? GREEN : B.fill === 'mountain' ? ROCK : B.spot === 'mall' ? MALLC : HOOD_COL[hoodOf(...B.b)];
function buildMap() {
  const c = document.createElement('canvas'), MX = 2 * (HALFX + 30), MZ = 2 * (HALFZ + 30); c.width = MX; c.height = MZ;
  const g = c.getContext('2d'), ox = HALFX + 30, oz = HALFZ + 30, H = ROAD / 2;
  g.fillStyle = '#1a1c22'; g.fillRect(0, 0, MX, MZ);
  if (MAP.river) { g.fillStyle = WATER; g.fillRect(0, 0, roadX(MAP.river.cols) + ox - H, roadZ(1) + oz - H); }
  for (const q of allSegs()) { g.fillStyle = q.kind === 'walk' ? '#8a7a5a' : '#4a4c54'; g.fillRect(q.x0 + ox - H, q.z0 + oz - H, q.x1 - q.x0 + ROAD, q.z1 - q.z0 + ROAD); }
  for (const B of MAP.blocks) { g.fillStyle = shade(blockCol(B), 0.62); g.fillRect(B.x0 + ox, B.z0 + oz, B.x1 - B.x0, B.z1 - B.z0); }
  g.fillStyle = 'rgba(190,196,214,.4)';
  for (const q of CITY.cols) { const w = q.x1 - q.x0, d = q.z1 - q.z0; if (q.car || w < 2 || d < 2 || w > 110 || d > 90 || Math.abs(q.x0) > HALFX + 10 || Math.abs(q.z0) > HALFZ + 2) continue; g.fillRect(q.x0 + ox, q.z0 + oz, w, d); }
  if (MAP.freeway) { g.fillStyle = '#767b86'; g.fillRect(0, WORLDZ + oz + 9, MX, 18); }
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
  // the street you're on
  if (!G.inside) {
    hud.stT = (hud.stT || 0) - dt;
    if (hud.stT <= 0) { hud.stT = 0.3; const c = pl.car; hud.street = streetAt(c ? c.x : pl.x, c ? c.z : pl.z, c ? c.a : pl.a); }
    if (hud.street) txt(g, hud.street, mx, my + mr + 37 * S, 12 * S, '#ffe9a0', 'center', true, 700);
  }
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
  top.push([(sv.silencer && !sv.silOff && (wk === 'pistol' || wk === 'smg') ? 'SILENCED ' : '') + WEAPONS[wk].name + (WEAPONS[wk].melee ? '' : '  ' + a), '#ffffff']);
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
    const armed = isGun(pl.weapon);
    if (G.dev === 'key' && armed) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; const cx = W / 2, cy = H / 2; g.beginPath(); g.moveTo(cx - 9, cy); g.lineTo(cx - 3, cy); g.moveTo(cx + 3, cy); g.lineTo(cx + 9, cy); g.moveTo(cx, cy - 9); g.lineTo(cx, cy - 3); g.moveTo(cx, cy + 3); g.lineTo(cx, cy + 9); g.stroke(); }
  }
  if (pl.target && !pl.target.dead) {
    const p = project(pl.target.x, 1.05, pl.target.z);
    if (p.ok) { const s = 18 * S; g.strokeStyle = pl.target.kind === 'ped' ? '#ffffff' : '#ff3a3a'; g.lineWidth = 3; brackets(g, p.x, p.y, s); }
  }
  // what you just broke, in dollars, floating up
  if (G.pops && G.pops.length) {
    G.pops = G.pops.filter(q => (q.t -= dt) > 0);
    for (const q of G.pops) { const p = project(q.x, q.y + (1.1 - q.t) * 0.7, q.z); if (!p.ok) continue; g.globalAlpha = Math.min(1, q.t * 2); txt(g, '-' + fmt$(q.amt), p.x, p.y, 15 * S, q.p.dead ? '#ff6a4a' : '#ffd23a', 'center', true, 800); g.globalAlpha = 1; }
  }
  // ---- progress + meters
  if (G.hud.gauge) {   // how much noise you're making (NIGHT CREEP)
    const q = G.hud.gauge, pw = 300 * S, px = W / 2 - pw / 2, py = objBottom + 32 * S;
    txt(g, q.label, W / 2, py - 24 * S, 13 * S, q.col, 'center'); bar(g, px, py, pw, 14 * S, clamp(q.k, 0, 1), q.col);
  }
  if (G.hud.progress) {
    const pw = 360 * S, ph = 16 * S, px = W / 2 - pw / 2, py = G.hud.progress.top ? objBottom + 32 * S : H * 0.64;   // the damage bar stays up top, out of the way of what you're hitting
    txt(g, G.hud.progress.label, W / 2, py - 26 * S, 13 * S, '#ffffff', 'center');
    bar(g, px, py, pw, ph, clamp(G.hud.progress.k, 0, 1), '#7dff8a');
  }
  if (G.hud.meter) drawMeter(g, W, H, S);
  // ---- prompt (bottom centre)
  if (G.hud.prompt && !G.frozen && G.mode === 'play') {
    const s = (touch ? '' : '[' + keyName() + '] ') + G.hud.prompt;
    setFont(g, 14 * S); const w = g.measureText(s).width + 30 * S;
    if (touch) {   // phones: under the minimap, out of the way of the thumbs and the car
      const px = 14 * S, py = 2 * mr + 84 * S;   // below the clock and the street name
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
    if (m.atm) {   // small, and a little down the street from the place it's at so it doesn't cover its icon
      const A = m.atm, [ax, az] = toMap(A.x + Math.cos(A.a) * 9, A.z - Math.sin(A.a) * 9); if (Math.hypot(ax, az) < r - isz * 0.5) drawIcon(g, cx + ax, cy + az, isz * 0.66, m); continue;
    }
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
    if (d > (m.atm ? 22 : 50) || d < 1.2) continue;
    const p = project(door.x + Math.sin(P.a || 0) * 0.6, m.low ? 2.9 : 6.2, door.z + Math.cos(P.a || 0) * 0.6); if (!p.ok) continue;
    const k = clamp(1.25 - d / 60, 0.45, 1) * S, a = clamp((50 - d) / 10, 0, 1) * (rayHit(px, pz, door.x + Math.sin(P.a || 0) * 1.2, door.z + Math.cos(P.a || 0) * 1.2, 1.5) < 0.98 ? 0.3 : 1);
    g.globalAlpha = a;
    drawIcon(g, p.x, p.y - 30 * k, 30 * k, m);
    txt(g, m.label, p.x, p.y - 8 * k, 12 * k, '#ffffff', 'center');
    if (m.sub) txt(g, m.sub, p.x, p.y + 10 * k, 9 * k, m.fill === MC.off ? '#a0a0a8' : m.edge && m.sub.includes('ROB') ? '#ffb0b0' : m.fill, 'center');
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- the full map: every block with its name on it
// V = { x, z: the world point in the middle, k: screen px per world unit }. main.js moves it (drag, cursor, zoom)
const KEYH = 24, FREEH = MAP.freeway ? 30 : 8;
const mapArea = () => ({ w: window.innerWidth, h: window.innerHeight - KEYH });
export function mapZooms() {
  const { w, h } = mapArea(), fit = Math.min(w / (2 * WORLDX + 8), h / (2 * WORLDZ + FREEH + 8)), read = 1.72 * clamp(Math.min(w / 844, h / 366), 0.95, 1.9);
  return { min: Math.min(fit, read), read, max: read * 1.8 };
}
export function clampMap(V) {
  const { w, h } = mapArea(), z = mapZooms(); V.k = clamp(V.k, z.min, z.max);
  const fit = (v, lo, hi, half) => hi - lo <= half * 2 ? (lo + hi) / 2 : clamp(v, lo + half, hi - half);
  V.x = fit(V.x, -WORLDX - 4, WORLDX + 4, w / 2 / V.k); V.z = fit(V.z, -WORLDZ - 4, WORLDZ + FREEH, h / 2 / V.k);
  return V;
}
export function mapToWorld(V, px, py) { const { w, h } = mapArea(); return [V.x + (px - w / 2) / V.k, V.z + (py - h / 2) / V.k]; }
export const worldToMap = (V, x, z) => { const { w, h } = mapArea(); return [w / 2 + (x - V.x) * V.k, h / 2 + (z - V.z) * V.k]; };
// the street labels: one every other block along each street
let labels = null, labelsFor = null;
function streetLabels() {
  if (labelsFor === MAP.id) return labels;
  const runs = {}; labels = []; labelsFor = MAP.id;
  for (const q of allSegs()) { const n = streetName(q.t, q.i, q.j); (runs[q.t + (q.t === 'v' ? q.i : q.j) + n] = runs[q.t + (q.t === 'v' ? q.i : q.j) + n] || []).push({ n, v: q.t === 'v', x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, at: q.t === 'v' ? q.j : q.i, walk: q.kind === 'walk' }); }
  for (const k in runs) { const r = runs[k].sort((a, b) => a.at - b.at), o = Math.floor((r.length - 1) / 2) % 2; r.forEach((q, i) => { if (i % 2 === o) labels.push(q); }); }
  return labels;
}
const WIDTH = {};   // text widths at 100px, so names can be sized to their block
function fitFont(g, s, want, maxW) { if (!WIDTH[s]) { g.font = '700 100px ' + HUD_FONT; WIDTH[s] = g.measureText(s).width / 100; } return Math.min(want, maxW / WIDTH[s]); }
// split a name into lines that fit a block
const LINES = {};
// the most even way to split a name over two lines
const twoLines = n => { const w = n.split(' '); let best = null; for (let i = 1; i < w.length; i++) { const q = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(q[0].length, q[1].length); if (!best || m < best.m) best = { q, m }; } return best.q; };
function nameLines(n, max) { const key = n + max; if (LINES[key]) return LINES[key]; const out = []; for (const w of n.split(' ')) { const l = out[out.length - 1]; if (l != null && (l + ' ' + w).length <= max) out[out.length - 1] = l + ' ' + w; else out.push(w); } return LINES[key] = out; }
export function drawBigMap(cv, V) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = window.innerWidth, H = window.innerHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'), k = V.k, { w, h } = mapArea(), R2 = ROAD / 2;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#14161c'; g.fillRect(0, 0, W, H);
  if (document.fonts && !hud.fontOK && document.fonts.status === 'loaded') { hud.fontOK = true; for (const q in WIDTH) delete WIDTH[q]; }
  const X = x => w / 2 + (x - V.x) * k, Y = z => h / 2 + (z - V.z) * k;
  const box = (x0, z0, x1, z1, col, r = 0) => { const a = X(x0), b = Y(z0), ww = (x1 - x0) * k, hh = (z1 - z0) * k; if (a > w || b > h || a + ww < 0 || b + hh < 0) return false; g.fillStyle = col; if (r) { rrect(g, a, b, ww, hh, r * k); g.fill(); } else g.fillRect(a, b, ww + 0.5, hh + 0.5); return true; };
  const word = (s, x, y, size, col) => { g.font = '700 ' + size + 'px ' + HUD_FONT; g.fillStyle = col; g.fillText(s, x, y); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // river, roads, freeway
  if (MAP.river) { const x1 = roadX(MAP.river.cols) - R2; box(-WORLDX - 60, -WORLDZ - 60, x1, roadZ(1) - R2, WATER); word(MAP.river.label, X((x1 - WORLDX) / 2), Y((roadZ(1) - R2 - WORLDZ) / 2), 17 * k, '#a8d4f4'); }
  for (const q of allSegs()) if (q.kind === 'road') box(q.x0 - R2, q.z0 - R2, q.x1 + R2, q.z1 + R2, ROADC);
  for (const q of allSegs()) if (q.kind === 'walk') box(q.x0 - R2, q.z0 + R2, q.x1 + R2, q.z1 - R2, WALKC);
  if (MAP.freeway) { const F = MAP.freeway; box(-WORLDX - 60, WORLDZ + 9, WORLDX + 60, WORLDZ + 24, '#767b86'); box(roadX(F.ramp) - 5, WORLDZ - 2, roadX(F.ramp) + 5, WORLDZ + 9, '#767b86'); for (const f of [-0.5, 0, 0.5]) word(F.name, X(f * 2 * HALFX * 0.8 + 32), Y(WORLDZ + 17), 10 * k, '#14161c'); word('RAMP CLOSED', X(roadX(F.ramp) + 30), Y(WORLDZ + 3.2), 7 * k, '#ff9a5a'); }
  // the blocks
  for (const B of MAP.blocks) {
    const I = blockInfo(B), big = B.w * B.h > 1, col = blockCol(B), houses = I.plain && col === HOOD_COL[hoodOf(...B.b)];
    if (!box(B.x0, B.z0, B.x1, B.z1, shade(col, I.shut ? 0.55 : houses && B.fill !== 'rail' ? 0.62 : 1), 2.6)) continue;
    const cx = X((B.x0 + B.x1) / 2), cy = Y((B.z0 + B.z1) / 2), bw = (B.x1 - B.x0) * k;
    if (I.mine) { g.strokeStyle = '#ffd23a'; g.lineWidth = 2.6 * k; rrect(g, X(B.x0) + 0.6 * k, Y(B.z0) + 0.6 * k, bw - 1.2 * k, (B.z1 - B.z0 - 1.2) * k, 2.6 * k); g.stroke(); }
    // the name
    let ls = nameLines(I.name, B.w > 1 ? 15 : 10); if (I.dot && !big && ls.length > 2) ls = twoLines(I.name);   // three lines would run into the dot
    const fs = Math.min(...ls.map(l => fitFont(g, l, (big && B.w > 1 ? 17 : I.plain ? 9.6 : 11.4) * k, bw - (I.plain ? 5 : 7) * k))), up = I.mine || I.note || I.shut;
    const mid = cy + (I.dot ? (up ? 1 : 4) * k : 0);
    ls.forEach((l, i) => word(l, cx, mid + (i - (ls.length - 1) / 2) * fs * 1.02, fs, I.shut || houses ? '#a9aebb' : I.plain ? '#dfe3d4' : '#ffffff'));
    if (I.dot) { g.fillStyle = I.shut ? '#777c88' : I.dot; g.beginPath(); g.arc(cx, big ? mid - ls.length * fs * 0.5 - 8 * k : Y(B.z0 + 10), (big ? 6 : 4.6) * k, 0, Math.PI * 2); g.fill(); }
    const tagY = mid + ls.length * fs * 0.51 + 5.4 * k;
    if (I.mine) { const tw = 27 * k, th = 8.6 * k; g.fillStyle = '#ffd23a'; rrect(g, cx - tw / 2, tagY - th / 2, tw, th, 1.4 * k); g.fill(); word(I.shut ? 'RAIDED' : 'YOURS', cx, tagY + 0.3 * k, 8 * k, '#14161c'); }
    else if (I.shut) word('CLOSED', cx, tagY - 0.6 * k, 8 * k, '#ff9a8a'); else if (I.note) word(I.note, cx, tagY + 2 * k, 9 * k, '#ffd23a');
    // the front door
    const D = B.spot && CITY.places[B.spot];
    if (D && D.door && !D.big) { const ns = Math.abs(Math.cos(D.a)) > 0.5, ex = X(ns ? D.door.x : D.a > 0 ? B.x1 : B.x0), ey = Y(ns ? (Math.cos(D.a) > 0 ? B.z1 : B.z0) : D.door.z), a = 6 * k, t = 2 * k; g.fillStyle = '#ffffff'; if (ns) g.fillRect(ex - a, Math.cos(D.a) > 0 ? ey - t : ey, a * 2, t); else g.fillRect(D.a > 0 ? ex - t : ex, ey - a, t, a * 2); }
  }
  // ATMs: a small tag in the corner of the block
  for (const A of CITY.atms) {
    const B = MAP.blocks.find(b => b.spot === A.P.name); if (!B) continue;
    const s = Math.sin(A.a), c = Math.cos(A.a), east = Math.abs(s) > 0.5 ? s > 0 : c > 0, south = Math.abs(c) > 0.5 ? c > 0 : s < 0, x = X(east ? B.x1 - 9 : B.x0 + 9), y = Y(south ? B.z1 - 5.2 : B.z0 + 5.2), tw = 15 * k, th = 7.4 * k;   // the corner it's nearest
    g.fillStyle = A.dead ? '#777c88' : MC.atm; rrect(g, x - tw / 2, y - th / 2, tw, th, 1.4 * k); g.fill(); word('ATM', x, y + 0.3 * k, 6.8 * k, '#ffffff');
  }
  // street names
  for (const q of streetLabels()) {
    const x = X(q.x), y = Y(q.z); if (x < -80 || y < -80 || x > w + 80 || y > h + 80) continue;
    const fs = fitFont(g, q.n, 8.6 * k, 56 * k);
    if (q.v) { g.save(); g.translate(x, y); g.rotate(-Math.PI / 2); word(q.n, 0, 0, fs, q.walk ? '#2a2110' : '#ffe9a0'); g.restore(); } else word(q.n, x, y, fs, '#ffe9a0');
  }
  // corner buyers (when you have product)
  const u = clamp(k / 1.72, 0.7, 1.5);
  if (carrying()) for (const b of CITY.buyers) { const x = X(b.x), y = Y(b.z); g.fillStyle = '#000'; g.fillRect(x - 5 * u, y - 5 * u, 10 * u, 10 * u); g.fillStyle = '#a8e0a0'; g.fillRect(x - 3.8 * u, y - 3.8 * u, 7.6 * u, 7.6 * u); }
  // job + opportunity markers: pulsing pins on top of everything, with a label
  const pulse = 1 + Math.sin(performance.now() / 180) * 0.15;
  const pin = (x, y, col, label) => {
    x = clamp(x, 14, w - 14); y = clamp(y, 46 * u, h - 6);   // off the screen: it waits at the edge, so you know which way to go
    g.save(); g.translate(x, y); g.scale(0.62 * u, 0.62 * u);
    g.fillStyle = col; g.globalAlpha = 0.25; g.beginPath(); g.arc(0, 0, 30 * pulse, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 18 * pulse, 0, Math.PI * 2); g.stroke();
    g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-6, -12, -16, -18, -16, -30); g.arc(0, -30, 16, Math.PI, 0); g.bezierCurveTo(16, -18, 6, -12, 0, 0); g.closePath(); g.stroke(); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.arc(0, -30, 6, 0, Math.PI * 2); g.fill();
    g.font = '800 20px ' + HUD_FONT; g.textAlign = 'center'; g.textBaseline = 'bottom'; const tw = g.measureText(label).width + 14; g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(-tw / 2, -76, tw, 26); g.fillStyle = col; g.fillText(label, 0, -52);
    g.restore();
  };
  for (const mk of G.markers) { if (Math.abs(mk.x) > WORLDX + 50 || Math.abs(mk.z) > WORLDZ + 50) continue; const opp = mk.col === 0x3ae0ff; pin(X(mk.x), Y(mk.z), opp ? '#3ae0ff' : '#ffd23a', opp ? 'OPPORTUNITY' : 'JOB'); }
  if (G.pin) pin(X(G.pin.x), Y(G.pin.z), '#ff4adf', 'MARKER');
  // the controller / keyboard cursor
  if (G.mapCur && G.mapCur.on) { const x = X(G.mapCur.x), y = Y(G.mapCur.z); g.strokeStyle = '#000'; for (const lw of [5, 2.5]) { g.lineWidth = lw; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.moveTo(x - 19, y); g.lineTo(x - 6, y); g.moveTo(x + 6, y); g.lineTo(x + 19, y); g.moveTo(x, y - 19); g.lineTo(x, y - 6); g.moveTo(x, y + 6); g.lineTo(x, y + 19); g.stroke(); g.strokeStyle = '#fff'; } }
  // you
  const pl = G.player, out = G.inside && !G.inside.home && (G.inside.place.out || G.inside.place), hm = G.inside && G.inside.home && CITY.places[G.inside.home === 'crashpad' ? 'safehouse' : G.inside.home], at = out || hm;
  const px = at ? at.x : pl.car ? pl.car.x : pl.x, pz = at ? at.z : pl.car ? pl.car.z : pl.z, a = at ? at.a : pl.car ? pl.car.a : pl.a;
  g.save(); g.translate(X(px), Y(pz)); g.rotate(Math.PI - a); g.scale(u, u); g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(0, -13); g.lineTo(9.5, 10); g.lineTo(0, 5); g.lineTo(-9.5, 10); g.closePath(); g.stroke(); g.fill(); g.restore();
}
// the key: one slim line along the bottom
export function mapKey() {
  const sq = c => '<i class="sq" style="background:' + c + '"></i>', dot = c => '<i style="background:' + c + '"></i>';
  $('mapKey').innerHTML = ['flats', 'down', 'docks', 'hills'].map(h => '<span>' + sq(HOOD_COL[h]) + HOOD_NAME[h] + '</span>').join('')
    + [['rob', 'ROB ONLY'], ['buy', 'BUY OR ROB'], ['home', 'HOME'], ['work', 'JOBS + SERVICES']].map(([q, t]) => '<span>' + dot(KIND[q]) + t + '</span>').join('') + (carrying() ? '<span>' + sq('#a8e0a0') + 'BUYERS</span>' : '') + '<span><i class="mine"></i>YOURS</span>';
}
void NAMES; void NBX; void NBZ; void BLK; void PITCH; void isCorner;
