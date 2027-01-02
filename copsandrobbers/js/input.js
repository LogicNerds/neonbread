// Input: keyboard + mouse (pointer lock), phone gestures (left drag = move / steer,
// right drag = look, right hold = gas in a car, see-through buttons), and a controller (PS names).
import { G, $, isCoarse, clamp } from './state.js';
import { Snd } from './audio.js';

export const In = {
  mx: 0, my: 0,                 // move: x = right, y = forward (-1..1)
  lookX: 0, lookY: 0,           // look delta this frame (radians)
  shoot: false, shootE: false,
  action: false, actionE: false,
  weaponE: false, pauseE: false, phoneE: false, mapE: false,
  gas: 0, brake: 0, steer: 0, hand: false,
  menu: { up: 0, down: 0, left: 0, right: 0, ok: 0, back: 0 },
  keys: {}, mouseDown: false, locked: false,
  touch: { mx: 0, my: 0, lookX: 0, lookY: 0, shoot: false, action: false, gas: false, brake: false, actionE: false, weaponE: false, pauseE: false, shootE: false, phoneE: false, mapE: false },
  pad: { prev: [], on: false },
  wantLock: false,
};
const K = In.keys;
const edge = { action: false, weapon: false, pause: false, shoot: false, phone: false, map: false };
const menuEdge = (k) => { In.menu[k] = 1; };

export function setDev(d) { if (G.dev !== d) { G.dev = d; document.body.dataset.dev = d; } }

export function initInput() {
  setDev(isCoarse() ? 'touch' : 'key');
  window.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT')) return;
    if (window.NBScores && window.NBScores.active) return;
    setDev('key'); Snd.unlock();
    const c = e.code;
    if (!K[c]) {
      if (c === 'KeyE' || c === 'KeyF') edge.action = true;
      if (c === 'KeyQ') edge.weapon = true;
      if (c === 'Tab') edge.phone = true;
      if (c === 'KeyP' || c === 'Escape') edge.pause = true;
      if (c === 'ArrowUp' || c === 'KeyW') menuEdge('up');
      if (c === 'ArrowDown' || c === 'KeyS') menuEdge('down');
      if (c === 'ArrowLeft' || c === 'KeyA') menuEdge('left');
      if (c === 'ArrowRight' || c === 'KeyD') menuEdge('right');
      if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') menuEdge('ok');
      if (c === 'Escape' || c === 'Backspace') menuEdge('back');
    }
    K[c] = true;
    if (/^(Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Tab)$/.test(c)) e.preventDefault();
  });
  window.addEventListener('keyup', e => { K[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in K) K[k] = false; In.mouseDown = false; });

  // mouse: pointer lock while playing on a computer
  const cv = $('view');
  document.addEventListener('mousemove', e => {
    if (!In.locked) return;
    In.lookX += e.movementX * 0.0032; In.lookY += e.movementY * 0.0028;
  });
  // a finger on the game screen itself (the phone buttons are hidden while you play with a controller): on the minimap it
  // opens the map, whatever you're playing with. Anywhere else it brings the phone buttons back; the controller takes over
  // again on its next press. preventDefault stops the browser's fake mouse click, which would grab the pointer.
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault(); Snd.unlock(); G.tapT = performance.now();
    if (G.mode !== 'play') return;
    const mh = G.hud && G.hud.mapHit;
    if (mh && Math.hypot(e.clientX - mh.x, e.clientY - mh.y) < mh.r + 10) { edge.map = true; return; }
    setDev('touch');
  });
  cv.addEventListener('mousedown', e => {
    setDev('key'); Snd.unlock();
    if (G.mode !== 'play') return;
    const mh = G.hud && G.hud.mapHit;   // clicking the minimap (mouse not locked yet) opens the full map
    if (!In.locked && mh && Math.hypot(e.clientX - mh.x, e.clientY - mh.y) < mh.r) { edge.map = true; return; }
    if (!In.locked) { requestLock(); return; }
    if (e.button === 0) { In.mouseDown = true; edge.shoot = true; }
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) In.mouseDown = false; });
  document.addEventListener('pointerlockchange', () => {
    In.locked = document.pointerLockElement === cv;
    // losing the lock with Escape pauses the game
    if (!In.locked && G.mode === 'play' && G.dev === 'key') edge.pause = true;
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());

  initTouch();
}
export function requestLock() { const cv = $('view'); try { const p = cv.requestPointerLock && cv.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
export function releaseLock() { if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { } } }

// ---------------------------------------------------------------- phone
let moveId = null, lookId = null, ox = 0, oy = 0, lx = 0, ly = 0;
function initTouch() {
  const zl = $('tLeft'), zr = $('tRight'), knob = $('tKnob'), ring = $('tRing');
  const R = 48;
  const T = In.touch;
  zl.addEventListener('pointerdown', e => {
    G.tapT = performance.now();
    e.preventDefault(); setDev('touch'); Snd.unlock();
    try { zl.setPointerCapture(e.pointerId); } catch (er) { }
    moveId = e.pointerId; ox = e.clientX; oy = e.clientY;
    ring.style.display = knob.style.display = 'block';
    ring.style.left = ox + 'px'; ring.style.top = oy + 'px'; knob.style.left = ox + 'px'; knob.style.top = oy + 'px';
    T.mx = T.my = 0;
  });
  zl.addEventListener('pointermove', e => {
    if (e.pointerId !== moveId) return;
    let dx = (e.clientX - ox) / R, dy = (e.clientY - oy) / R;
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    T.mx = Math.abs(dx) < 0.12 ? 0 : dx; T.my = Math.abs(dy) < 0.12 ? 0 : -dy;
    knob.style.left = (ox + dx * R) + 'px'; knob.style.top = (oy + dy * R) + 'px';
  });
  const endL = e => { if (e.pointerId !== moveId) return; moveId = null; T.mx = T.my = 0; ring.style.display = knob.style.display = 'none'; };
  zl.addEventListener('pointerup', endL); zl.addEventListener('pointercancel', endL); zl.addEventListener('lostpointercapture', endL);

  zr.addEventListener('pointerdown', e => {
    G.tapT = performance.now();
    e.preventDefault(); setDev('touch'); Snd.unlock();
    try { zr.setPointerCapture(e.pointerId); } catch (er) { }
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY; T.gas = true;
  });
  zr.addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    T.lookX += (e.clientX - lx) * 0.0085; T.lookY += (e.clientY - ly) * 0.007; lx = e.clientX; ly = e.clientY;
  });
  const endR = e => { if (e.pointerId !== lookId) return; lookId = null; T.gas = false; };
  zr.addEventListener('pointerup', endR); zr.addEventListener('pointercancel', endR); zr.addEventListener('lostpointercapture', endR);

  const btn = (id, down, up) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => { G.tapT = performance.now(); e.preventDefault(); e.stopPropagation(); setDev('touch'); Snd.unlock(); try { b.setPointerCapture(e.pointerId); } catch (er) { } b.classList.add('down'); down(); });
    const u = e => { b.classList.remove('down'); if (up) up(); };
    b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('lostpointercapture', u);
  };
  btn('tShoot', () => { T.shoot = true; T.shootE = true; }, () => { T.shoot = false; });
  btn('tAction', () => { T.action = true; T.actionE = true; }, () => { T.action = false; });
  btn('tWeapon', () => { T.weaponE = true; });
  btn('tBrake', () => { T.brake = true; }, () => { T.brake = false; });
  btn('tPause', () => { T.pauseE = true; });
  btn('tPhone', () => { T.phoneE = true; });
  btn('tMap', () => { T.mapE = true; });
}
export function resetTouchSticks() { In.touch.mx = In.touch.my = 0; In.touch.gas = In.touch.shoot = In.touch.action = In.touch.brake = false; }

// ---------------------------------------------------------------- controller
const dz = v => Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82;
function readPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let p = null; for (const q of pads) if (q && q.connected && q.buttons && q.buttons.length >= 10) { p = q; break; }
  if (!p) { In.pad.on = false; return null; }
  const b = i => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4));
  const v = i => p.buttons[i] ? p.buttons[i].value : 0;
  const prev = In.pad.prev, now = [];
  for (let i = 0; i < 18; i++) now[i] = b(i);
  const pressed = i => now[i] && !prev[i];
  const ax = p.axes || [];
  const st = { lx: dz(ax[0] || 0), ly: dz(ax[1] || 0), rx: dz(ax[2] || 0), ry: dz(ax[3] || 0), r2: Math.max(v(7), b(7) ? 1 : 0), l2: Math.max(v(6), b(6) ? 1 : 0), now, pressed };
  const any = now.some(x => x) || Math.abs(st.lx) + Math.abs(st.ly) + Math.abs(st.rx) + Math.abs(st.ry) > 0.3;
  if (any) { setDev('pad'); In.pad.on = true; }
  In.pad.prev = now;
  return st;
}

// called once per frame before the game update
let stickHeld = { up: 0, down: 0, left: 0, right: 0 };
export function pollInput(dt, inCar) {
  const T = In.touch, P = readPad();
  // move
  let mx = 0, my = 0;
  if (K.KeyA) mx -= 1; if (K.KeyD) mx += 1; if (K.KeyW) my += 1; if (K.KeyS) my -= 1;
  if (P) { mx += P.lx; my -= P.ly; }
  mx += T.mx; my += T.my;
  const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
  In.mx = mx; In.my = my; In.sprint = !!(K.ShiftLeft || K.ShiftRight);
  // look (on a phone in a car the right thumb is the gas pedal, so its drags don't turn the camera)
  if (inCar) { T.lookX = 0; T.lookY = 0; }
  let lxx = In.lookX + T.lookX, lyy = In.lookY + T.lookY;
  if (K.ArrowLeft) lxx -= 2.2 * dt; if (K.ArrowRight) lxx += 2.2 * dt; if (K.ArrowUp) lyy -= 1.4 * dt; if (K.ArrowDown) lyy += 1.4 * dt;
  if (P) { lxx += P.rx * 2.6 * dt; lyy += P.ry * 1.8 * dt; }
  In.padRX = P ? P.rx : 0;
  In.lookX = 0; In.lookY = 0; T.lookX = 0; T.lookY = 0;
  In.lookDX = lxx; In.lookDY = lyy;
  In.arrowX = (K.ArrowRight ? 1 : 0) - (K.ArrowLeft ? 1 : 0); In.arrowY = (K.ArrowDown ? 1 : 0) - (K.ArrowUp ? 1 : 0);   // map cursor
  // buttons
  const padShoot = P ? (inCar ? P.now[5] : P.r2 > 0.4) : false;
  In.shoot = In.mouseDown || T.shoot || padShoot;
  In.shootE = edge.shoot || T.shootE || (P ? (inCar ? P.pressed(5) : (P.now[7] && !In.pad.r2prev)) : false);
  if (P) In.pad.r2prev = P.now[7];
  In.action = !!(K.KeyE || K.KeyF || T.action || (P && (P.now[0] || P.now[2])));
  In.actionE = edge.action || T.actionE || (P ? (P.pressed(0) || P.pressed(2)) : false);
  In.weaponE = edge.weapon || T.weaponE || (P ? P.pressed(3) : false);
  In.pauseE = edge.pause || T.pauseE || (P ? P.pressed(9) : false);
  In.phoneE = edge.phone || T.phoneE || (P ? (P.pressed(8) || P.pressed(17)) : false);   // Tab / phone button / Share or touchpad
  In.mapE = edge.map || T.mapE;
  edge.action = edge.weapon = edge.pause = edge.shoot = edge.phone = edge.map = false; T.actionE = T.weaponE = T.pauseE = T.shootE = T.phoneE = T.mapE = false;
  // car
  In.steer = clamp(mx, -1, 1);
  In.gas = Math.max(K.KeyW || K.ArrowUp ? 1 : 0, T.gas ? 1 : 0, P ? P.r2 : 0);
  In.brake = Math.max(K.KeyS || K.ArrowDown ? 1 : 0, T.brake ? 1 : 0, P ? P.l2 : 0);
  In.hand = !!K.Space;
  // menus (keyboard edges are set in keydown; the controller and stick feed the same flags)
  if (P) {
    if (P.pressed(12)) menuEdge('up'); if (P.pressed(13)) menuEdge('down'); if (P.pressed(14)) menuEdge('left'); if (P.pressed(15)) menuEdge('right');
    if (P.pressed(0)) menuEdge('ok'); if (P.pressed(1)) menuEdge('back');
    const rep = (dir, on) => { if (on) { stickHeld[dir] += dt; if (stickHeld[dir] === dt || stickHeld[dir] > 0.45) { menuEdge(dir); if (stickHeld[dir] > 0.45) stickHeld[dir] = 0.3; } } else stickHeld[dir] = 0; };
    rep('up', P.ly < -0.6); rep('down', P.ly > 0.6); rep('left', P.lx < -0.6); rep('right', P.lx > 0.6);
  }
}
export function takeMenu() { const m = Object.assign({}, In.menu); for (const k in In.menu) In.menu[k] = 0; return m; }
