// Mini-games played full screen over the game: 8-BALL on your pool table (top-down, real physics, vs the computer)
// and 9 HOLES OF GOLF at the golf club (top-down holes, three-tap swing meter, wind, putting, vs a computer golfer).
// Touch / mouse / keyboard / controller. Everything is drawn on one canvas at 1600 x 900 (letterboxed).
const W = 1600, H = 900;
let box = null, cv = null, g = null, raf = 0, last = 0, game = null, done = null;
const P = { x: 0, y: 0, down: false, sx: 0, sy: 0, id: null, tapped: false };
const K = {};
let padPrev = [];

// ---------------------------------------------------------------- the overlay
function open(gm, onEnd) {
  close(true);
  game = gm; done = onEnd; window.__MG = gm;
  box = document.createElement('div'); box.id = 'mgBox';
  box.innerHTML = '<canvas width="' + W + '" height="' + H + '"></canvas><button class="mgX" aria-label="Quit">&times;</button>';
  document.body.appendChild(box);
  cv = box.querySelector('canvas'); g = cv.getContext('2d');
  box.querySelector('.mgX').addEventListener('click', () => askQuit());
  cv.addEventListener('pointerdown', pd); cv.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu); window.addEventListener('pointercancel', pu);
  window.addEventListener('keydown', kd, true); window.addEventListener('keyup', ku, true);
  padPrev = [];
  last = performance.now(); raf = requestAnimationFrame(loop);
}
function close(silent) {
  if (!box) return;
  cancelAnimationFrame(raf); box.remove(); box = null;
  window.removeEventListener('pointerup', pu); window.removeEventListener('pointercancel', pu);
  window.removeEventListener('keydown', kd, true); window.removeEventListener('keyup', ku, true);
  for (const k in K) K[k] = false;
  const d = done, gm = game; game = null; done = null;
  if (!silent && d) d(gm.result || { quit: true });
}
let quitT = 0;
function askQuit() { if (performance.now() - quitT < 2500) { game.result = { quit: true }; close(); } else { quitT = performance.now(); } }
const toLocal = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
function pd(e) { if (P.id != null) return; P.id = e.pointerId; const [x, y] = toLocal(e); P.x = P.sx = x; P.y = P.sy = y; P.down = true; P.tapped = false; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); if (game.down) game.down(x, y); }
function pm(e) { const [x, y] = toLocal(e); if (P.id != null && e.pointerId !== P.id) return; P.x = x; P.y = y; if (game.move) game.move(x, y, P.down); }
function pu(e) { if (e.pointerId !== P.id) return; P.id = null; P.down = false; if (game.up) game.up(P.x, P.y); }
function kd(e) { if (!box) return; e.stopImmediatePropagation(); if (e.code === 'Escape') { askQuit(); return; } const was = K[e.code]; K[e.code] = true; if (!was && game.key) game.key(e.code); if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); }
function ku(e) { if (!box) return; e.stopImmediatePropagation(); K[e.code] = false; if (game.keyUp) game.keyUp(e.code); }
// controller: raw Gamepad API (Cross 0, Circle 1, Square 2, Triangle 3, L1 4, R1 5, L2 6, R2 7, d-pad 12-15)
function pad() {
  const ps = navigator.getGamepads ? navigator.getGamepads() : []; let p = null; for (const q of ps) if (q && q.connected) { p = q; break; }
  if (!p) return null;
  const now = p.buttons.map(b => b.pressed), pressed = i => now[i] && !padPrev[i], released = i => !now[i] && padPrev[i];
  const dz = v => Math.abs(v) < 0.15 ? 0 : v;
  const o = { lx: dz(p.axes[0] || 0), ly: dz(p.axes[1] || 0), rx: dz(p.axes[2] || 0), ry: dz(p.axes[3] || 0), now, pressed, released };
  padPrev = now; return o;
}
function loop(t) {
  if (!box) return;
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const p = pad();
  if (p && p.pressed(1)) askQuit();
  game.update(dt, p);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  game.draw(g);
  if (performance.now() - quitT < 2500) banner('QUIT? PRESS X / ESC / CIRCLE AGAIN (YOU LOSE THE BET)', '#ff6a6a', 860);
  if (game.over && game.overT > 0) { game.overT -= dt; if (game.overT <= 0) { close(); return; } }
  raf = requestAnimationFrame(loop);
}
function banner(text, col, y = 450, size = 34) {
  g.font = '800 ' + size + 'px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 50; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(W / 2 - w / 2, y - size * 0.8, w, size * 1.6);
  g.fillStyle = col; g.fillText(text, W / 2, y);
}
function text(t, x, y, size, col, align = 'left', weight = 800) { g.font = weight + ' ' + size + 'px "Barlow Condensed", sans-serif'; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, x, y); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

// ================================================================ 8-BALL
// table playing surface (inside the cushions)
const T0 = { x0: 200, y0: 170, x1: 1400, y1: 770 }, BR = 14, POCKETS = [[T0.x0, T0.y0, 30], [800, T0.y0 - 4, 26], [T0.x1, T0.y0, 30], [T0.x0, T0.y1, 30], [800, T0.y1 + 4, 26], [T0.x1, T0.y1, 30]];
const BCOL = ['#ffffff', '#f2c41a', '#1f5fd0', '#d8282a', '#6a2a9a', '#ff7a1a', '#1a8a3a', '#7a1a1a', '#111111', '#f2c41a', '#1f5fd0', '#d8282a', '#6a2a9a', '#ff7a1a', '#1a8a3a', '#7a1a1a'];
const kindOf = n => n === 0 ? 'cue' : n === 8 ? 'eight' : n < 8 ? 'solids' : 'stripes';
export function playPool({ level = 'medium', bet = 0 }, onEnd) {
  const balls = [];
  const add = (n, x, y) => balls.push({ n, x, y, vx: 0, vy: 0, in: false });
  add(0, 500, 470);
  // the rack: 8 in the middle, a solid and a stripe in the back corners
  const fx = 1080, fy = 470, order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15].filter(n => n !== 8 && n !== 1 && n !== 15).sort(() => Math.random() - 0.5);
  const spots = []; for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++) spots.push([fx + i * BR * 2 * 0.87, fy + (j - i / 2) * BR * 2.02]);
  spots.forEach((s, k) => { const n = k === 4 ? 8 : k === 10 ? 1 : k === 14 ? 15 : order.pop(); add(n, s[0], s[1]); });
  const S = {
    balls, turn: 'you', group: { you: null, cpu: null }, aim: Math.PI / 2, power: 0, charging: false, moving: false, inHand: false, msg: 'YOUR BREAK', msgT: 3,
    shot: null, cpuT: 0, cpuPlan: null, level, bet, over: false, overT: 0, result: null, drag: false, firstShot: true,
  };
  const cue = () => balls[0];
  const free = (x, y) => x > T0.x0 + BR && x < T0.x1 - BR && y > T0.y0 + BR && y < T0.y1 - BR && !balls.some(b => b.n && !b.in && Math.hypot(b.x - x, b.y - y) < BR * 2.1);
  const mine = who => S.group[who] ? balls.filter(b => !b.in && kindOf(b.n) === S.group[who]) : balls.filter(b => !b.in && b.n && b.n !== 8);
  const say = (m, t = 2.4) => { S.msg = m; S.msgT = t; };
  function shoot(power) {
    if (S.moving || S.over) return;
    const c = cue(), v = 300 + power * 2100;
    c.vx = Math.sin(S.aim) * v; c.vy = -Math.cos(S.aim) * v;
    S.moving = true; S.shot = { first: null, potted: [], cue: false }; S.power = 0; S.charging = false;
  }
  // where the cue ball goes: first ball or cushion it meets
  function guide() {
    const c = cue(), dx = Math.sin(S.aim), dy = -Math.cos(S.aim);
    let best = 1e9, hit = null;
    for (const b of balls) { if (b === c || b.in) continue; const ox = b.x - c.x, oy = b.y - c.y, t = ox * dx + oy * dy; if (t < 0) continue; const d2 = ox * ox + oy * oy - t * t, rr = (2 * BR) ** 2; if (d2 > rr) continue; const tt = t - Math.sqrt(rr - d2); if (tt < best) { best = tt; hit = b; } }
    const wall = Math.min(dx > 0 ? (T0.x1 - BR - c.x) / dx : dx < 0 ? (T0.x0 + BR - c.x) / dx : 1e9, dy > 0 ? (T0.y1 - BR - c.y) / dy : dy < 0 ? (T0.y0 + BR - c.y) / dy : 1e9);
    if (!hit || wall < best) return { x: c.x + dx * wall, y: c.y + dy * wall, hit: null };
    const gx = c.x + dx * best, gy = c.y + dy * best, nx = hit.x - gx, ny = hit.y - gy, nl = Math.hypot(nx, ny) || 1;
    return { x: gx, y: gy, hit, ox: nx / nl, oy: ny / nl };
  }
  // the computer: ghost-ball shots at every pocket, best clear one, with aim error by difficulty
  function cpuPlan() {
    const c = cue(), targets = S.group.cpu && mine('cpu').length === 0 ? balls.filter(b => b.n === 8 && !b.in) : mine('cpu');
    const blocked = (ax, ay, bx, by, skip) => balls.some(o => { if (o.in || skip.includes(o)) return false; const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (L < 1) return false; const t = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / (L * L), 0, 1); return Math.hypot(ax + dx * t - o.x, ay + dy * t - o.y) < BR * 2; });
    let best = null;
    for (const t of targets) for (const [px, py] of POCKETS) {
      const dx = px - t.x, dy = py - t.y, d2 = Math.hypot(dx, dy), ux = dx / d2, uy = dy / d2, gx = t.x - ux * BR * 2, gy = t.y - uy * BR * 2;
      const ax = gx - c.x, ay = gy - c.y, d1 = Math.hypot(ax, ay); if (d1 < 1) continue;
      const cut = Math.acos(clamp((ax * ux + ay * uy) / d1, -1, 1)); if (cut > 1.25) continue;
      if (blocked(c.x, c.y, gx, gy, [c, t]) || blocked(t.x, t.y, px, py, [t])) continue;
      const score = Math.cos(cut) * 1.4 - (d1 + d2) / 1400;
      if (!best || score > best.score) best = { score, aim: Math.atan2(ax, -ay), power: clamp((d1 + d2 * 1.5) / 1500 + 0.18 + cut * 0.12, 0.22, 0.95) };
    }
    if (!best) { const t = targets.slice().sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0] || balls.find(b => b.n && !b.in); best = { aim: Math.atan2(t.x - c.x, -(t.y - c.y)), power: 0.45 }; }
    const err = { easy: 0.075, medium: 0.03, hard: 0.009 }[S.level];
    best.aim += rnd(-err, err); best.power = clamp(best.power + rnd(-0.06, 0.06), 0.2, 1);
    return best;
  }
  function cpuPlace() {   // ball in hand: put it behind a good shot, else the head spot
    const c = cue(), t = (S.group.cpu && mine('cpu').length === 0 ? balls.filter(b => b.n === 8 && !b.in) : mine('cpu'))[0];
    if (t) for (const [px, py] of POCKETS) { const dx = t.x - px, dy = t.y - py, L = Math.hypot(dx, dy), x = t.x + dx / L * 160, y = t.y + dy / L * 160; if (free(x, y)) { c.x = x; c.y = y; return; } }
    for (let k = 0; k < 50; k++) { const x = rnd(T0.x0 + 40, 700), y = rnd(T0.y0 + 40, T0.y1 - 40); if (free(x, y)) { c.x = x; c.y = y; return; } }
  }
  function endShot() {
    const sh = S.shot, who = S.turn, other = who === 'you' ? 'cpu' : 'you'; S.shot = null;
    const pottedNums = sh.potted.filter(n => n), eight = pottedNums.includes(8);
    let foul = sh.cue || sh.first == null;
    const clearedBefore = !!S.group[who] && mine(who).length === 0 && !pottedNums.some(n => kindOf(n) === S.group[who]);
    if (!foul && S.group[who]) { const k = kindOf(sh.first); if (!(k === S.group[who] || (k === 'eight' && clearedBefore))) foul = true; }
    if (!foul && !S.group[who] && sh.first === 8) foul = true;
    if (eight) {
      const ok = !foul && clearedBefore;
      finish(ok ? who : other, ok ? (who === 'you' ? 'YOU SANK THE 8. YOU WIN' : 'THE COMPUTER SANK THE 8') : (who === 'you' ? 'YOU SANK THE 8 TOO EARLY' : 'THE COMPUTER SANK THE 8 TOO EARLY'));
      return;
    }
    // first legal pot decides solids / stripes
    if (!S.group[who] && !foul) { const n = pottedNums.find(n => n !== 8); if (n) { S.group[who] = kindOf(n); S.group[other] = S.group[who] === 'solids' ? 'stripes' : 'solids'; say((who === 'you' ? 'YOU\'RE ' : 'COMPUTER IS ') + S.group[who].toUpperCase()); } }
    const mineIn = pottedNums.some(n => S.group[who] ? kindOf(n) === S.group[who] : n !== 8);
    if (sh.cue) { const c = cue(); c.in = false; c.vx = c.vy = 0; c.x = 500; c.y = 470; }
    if (foul) { S.turn = other; S.inHand = true; say(sh.cue ? 'SCRATCH! ' + (other === 'you' ? 'BALL IN HAND' : 'COMPUTER HAS BALL IN HAND') : 'FOUL! ' + (other === 'you' ? 'BALL IN HAND' : 'COMPUTER HAS BALL IN HAND')); if (other === 'cpu') { cpuPlace(); S.inHand = false; } }
    else if (!mineIn) { S.turn = other; if (!S.msgT || S.msgT < 0.5) say(other === 'you' ? 'YOUR SHOT' : 'COMPUTER\'S SHOT', 1.4); }
    else if (!S.msgT || S.msgT < 0.5) say(who === 'you' ? 'NICE. SHOOT AGAIN' : 'COMPUTER SHOOTS AGAIN', 1.4);
    S.cpuT = 1.0; S.cpuPlan = null; S.firstShot = false;
  }
  function finish(winner, why) { S.over = true; S.overT = 3.6; S.result = { win: winner === 'you', bet: S.bet }; say(why + (S.bet ? (winner === 'you' ? '  +$' + (S.bet * 2).toLocaleString() : '  -$' + S.bet.toLocaleString()) : ''), 9); }
  function physics(dt) {
    const n = 10, h = dt / n;
    for (let s = 0; s < n; s++) {
      for (const b of balls) {
        if (b.in) continue;
        b.x += b.vx * h; b.y += b.vy * h;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 0) { const ns = Math.max(0, sp - 260 * h) * (1 - 0.25 * h); b.vx *= ns / sp; b.vy *= ns / sp; if (ns < 4) b.vx = b.vy = 0; }
        // pockets
        for (const [px, py, pr] of POCKETS) if (Math.hypot(b.x - px, b.y - py) < pr) { b.in = true; b.vx = b.vy = 0; if (S.shot) { if (b.n === 0) S.shot.cue = true; else S.shot.potted.push(b.n); } break; }
        if (b.in) continue;
        // cushions (but not across a pocket mouth)
        const nearP = POCKETS.some(([px, py, pr]) => Math.hypot(b.x - px, b.y - py) < pr + BR * 1.6);
        if (!nearP) {
          if (b.x < T0.x0 + BR) { b.x = T0.x0 + BR; b.vx = Math.abs(b.vx) * 0.78; } if (b.x > T0.x1 - BR) { b.x = T0.x1 - BR; b.vx = -Math.abs(b.vx) * 0.78; }
          if (b.y < T0.y0 + BR) { b.y = T0.y0 + BR; b.vy = Math.abs(b.vy) * 0.78; } if (b.y > T0.y1 - BR) { b.y = T0.y1 - BR; b.vy = -Math.abs(b.vy) * 0.78; }
        } else { b.x = clamp(b.x, T0.x0 - 20, T0.x1 + 20); b.y = clamp(b.y, T0.y0 - 20, T0.y1 + 20); }
      }
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], b = balls[j]; if (a.in || b.in) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= BR * 2 || d === 0) continue;
        const nx = dx / d, ny = dy / d, ov = (BR * 2 - d) / 2; a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
        const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; if (rv <= 0) continue;
        const imp = rv * 0.97; a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
        if (S.shot && S.shot.first == null) { if (a.n === 0) S.shot.first = b.n; else if (b.n === 0) S.shot.first = a.n; }
      }
    }
    if (S.moving && balls.every(b => b.in || (b.vx === 0 && b.vy === 0))) { S.moving = false; endShot(); }
  }
  const gm = {
    S,
    get over() { return S.over; }, get overT() { return S.overT; }, set overT(v) { S.overT = v; }, get result() { return S.result; }, set result(v) { S.result = v; },
    update(dt, p) {
      S.msgT = Math.max(0, S.msgT - dt);
      if (S.moving) { physics(dt); return; }
      if (S.over) return;
      const c = cue();
      if (S.turn === 'cpu') {
        S.cpuT -= dt; if (S.cpuT > 0) return;
        if (!S.cpuPlan) { S.cpuPlan = cpuPlan(); S.cpuT = 0.7; return; }
        S.aim += ((S.cpuPlan.aim - S.aim + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 8);
        if (S.cpuT < -0.5) { S.aim = S.cpuPlan.aim; shoot(S.cpuPlan.power); }
        return;
      }
      // your turn: ball in hand (move it, then confirm), aim, charge
      if (S.inHand) {
        let mx = 0, my = 0; if (p) { mx += p.lx; my += p.ly; } if (K.ArrowLeft || K.KeyA) mx -= 1; if (K.ArrowRight || K.KeyD) mx += 1; if (K.ArrowUp || K.KeyW) my -= 1; if (K.ArrowDown || K.KeyS) my += 1;
        if (mx || my) { const x = clamp(c.x + mx * 420 * dt, T0.x0 + BR, T0.x1 - BR), y = clamp(c.y + my * 420 * dt, T0.y0 + BR, T0.y1 - BR); if (free(x, y)) { c.x = x; c.y = y; } }
        if (p && p.pressed(0) && free(c.x, c.y)) { S.inHand = false; S.ignorePad = true; say('AIM YOUR SHOT', 1.2); }
        return;
      }
      if (p && S.ignorePad && !p.now[0]) S.ignorePad = false;
      if (p && !S.ignorePad) {
        if (Math.hypot(p.lx, p.ly) > 0.5) { const want = Math.atan2(p.lx, -p.ly); S.aim += ((want - S.aim + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 10); }
        S.aim += p.rx * dt * 0.35;
        if (p.now[0]) { S.charging = true; S.power = Math.min(1, S.power + dt * 0.85); } else if (S.charging && p.released(0)) shoot(S.power);
      }
      const fine = K.ShiftLeft || K.ShiftRight ? 0.25 : 1.4;
      if (K.ArrowLeft || K.KeyA) S.aim -= dt * fine; if (K.ArrowRight || K.KeyD) S.aim += dt * fine;
      if ((K.Space || K.Enter) && !S.ignoreKey) { S.charging = true; S.power = Math.min(1, S.power + dt * 0.85); }
    },
    keyUp(code) { if (code === 'Space' || code === 'Enter') { if (S.ignoreKey) { S.ignoreKey = false; return; } } if ((code === 'Space' || code === 'Enter') && S.charging && S.turn === 'you' && !S.moving && !S.inHand) shoot(S.power); },
    key(code) { if (S.inHand && S.turn === 'you' && (code === 'Enter' || code === 'Space') && free(cue().x, cue().y)) { S.inHand = false; S.charging = false; S.power = 0; S.ignoreKey = true; } },
    // touch / mouse: drag back from anywhere like a slingshot; ball in hand: tap where it goes
    down(x, y) { if (S.turn !== 'you' || S.moving || S.over) return; if (S.inHand) { if (free(x, y)) { const c = cue(); c.x = x; c.y = y; S.inHand = false; S.justPlaced = true; } return; } S.drag = true; },
    move(x, y, down) {
      if (S.turn !== 'you' || S.moving || S.inHand || S.over) return; const c = cue();
      if (down && S.drag) { const dx = P.sx - x, dy = P.sy - y, L = Math.hypot(dx, dy); if (L > 12) { S.aim = Math.atan2(dx, -dy); S.power = clamp((L - 12) / 260, 0, 1); S.charging = true; } }
      else if (!down) S.aim = Math.atan2(x - c.x, -(y - c.y));   // mouse hover aims
    },
    up() { if (S.justPlaced) { S.justPlaced = false; return; } if (S.drag && S.charging && S.power > 0.03) shoot(S.power); S.drag = false; S.charging = false; S.power = 0; },
    draw(g) {
      g.fillStyle = '#0c0d12'; g.fillRect(0, 0, W, H);
      // rails + felt + pockets
      g.fillStyle = '#5a3418'; roundRect(g, T0.x0 - 46, T0.y0 - 46, T0.x1 - T0.x0 + 92, T0.y1 - T0.y0 + 92, 30); g.fill();
      g.fillStyle = '#7a4a24'; roundRect(g, T0.x0 - 36, T0.y0 - 36, T0.x1 - T0.x0 + 72, T0.y1 - T0.y0 + 72, 24); g.fill();
      g.fillStyle = '#1e7a46'; g.fillRect(T0.x0 - 14, T0.y0 - 14, T0.x1 - T0.x0 + 28, T0.y1 - T0.y0 + 28);
      g.fillStyle = '#229052'; g.fillRect(T0.x0, T0.y0, T0.x1 - T0.x0, T0.y1 - T0.y0);
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(500, T0.y0); g.lineTo(500, T0.y1); g.stroke();
      for (const [px, py, pr] of POCKETS) { g.fillStyle = '#060606'; g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill(); }
      for (const d of [400, 600, 1000, 1200]) { g.fillStyle = '#e8d8a0'; g.beginPath(); g.arc(d, T0.y0 - 30, 4, 0, 7); g.arc(d, T0.y1 + 30, 4, 0, 7); g.fill(); }
      // aim guide + cue
      const c = cue();
      if (!S.moving && !S.over && !c.in) {
        if (S.inHand && S.turn === 'you') { g.strokeStyle = '#ffd23a'; g.setLineDash([6, 6]); g.beginPath(); g.arc(c.x, c.y, BR + 10, 0, 7); g.stroke(); g.setLineDash([]); }
        else {
          const gd = guide();
          if (S.turn === 'you' || S.cpuPlan) {
            g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([8, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(gd.x, gd.y); g.stroke(); g.setLineDash([]);
            g.strokeStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(gd.x, gd.y, BR, 0, 7); g.stroke();
            if (gd.hit && S.turn === 'you') { g.strokeStyle = 'rgba(255,210,58,.8)'; g.beginPath(); g.moveTo(gd.hit.x, gd.hit.y); g.lineTo(gd.hit.x + gd.ox * 110, gd.hit.y + gd.oy * 110); g.stroke(); }
          }
          const back = 22 + S.power * 90, dx = Math.sin(S.aim), dy = -Math.cos(S.aim);
          g.strokeStyle = '#d8b070'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(c.x - dx * back, c.y - dy * back); g.lineTo(c.x - dx * (back + 380), c.y - dy * (back + 380)); g.stroke();
          g.strokeStyle = '#2a1a0a'; g.lineWidth = 11; g.beginPath(); g.moveTo(c.x - dx * (back + 300), c.y - dy * (back + 300)); g.lineTo(c.x - dx * (back + 380), c.y - dy * (back + 380)); g.stroke(); g.lineCap = 'butt'; g.lineWidth = 1;
        }
      }
      for (const b of balls) if (!b.in) drawBall(g, b.x, b.y, b.n);
      // power bar
      if (S.turn === 'you' && !S.moving && !S.inHand) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(1460, 250, 40, 440); g.fillStyle = S.power > 0.85 ? '#ff3a3a' : '#ffd23a'; g.fillRect(1466, 684 - 428 * S.power, 28, 428 * S.power); text('POWER', 1480, 230, 20, '#c8cce0', 'center'); }
      // the scoreboard
      const grp = w => S.group[w] ? S.group[w].toUpperCase() : 'OPEN TABLE';
      text('YOU · ' + grp('you'), 210, 70, 32, S.turn === 'you' ? '#ffd23a' : '#c8cce0');
      text('COMPUTER (' + S.level.toUpperCase() + ') · ' + grp('cpu'), 1390, 70, 32, S.turn === 'cpu' ? '#ffd23a' : '#c8cce0', 'right');
      if (S.bet) text('BET $' + S.bet.toLocaleString(), W / 2, 70, 30, '#7dff8a', 'center');
      const row = (who, x, al) => { const k = S.group[who]; if (!k) return; const left = balls.filter(b => b.n && kindOf(b.n) === k && !b.in); left.forEach((b, i) => drawBall(g, x + (al === 'left' ? i * 34 : -i * 34), 118, b.n, 12)); };
      row('you', 222, 'left'); row('cpu', 1378, 'right');
      const hint = S.turn !== 'you' || S.moving ? '' : S.inHand ? 'BALL IN HAND: TAP WHERE IT GOES · STICK / ARROWS + CROSS / ENTER' : 'DRAG BACK TO SHOOT · MOUSE AIMS · STICK AIMS, HOLD CROSS · ARROWS AIM, HOLD SPACE';
      text(hint, W / 2, 846, 22, '#8a8ea0', 'center', 700);
      if (S.msgT > 0 || S.over) banner(S.msg, S.over ? (S.result.win ? '#7dff8a' : '#ff6a6a') : '#ffffff', 450, S.over ? 46 : 34);
    },
  };
  open(gm, onEnd);
}
function drawBall(g, x, y, n, r = BR) {
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(x + 2, y + 3, r, 0, 7); g.fill();
  const stripe = n > 8;
  g.fillStyle = stripe ? '#f4f2ea' : BCOL[n]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  if (stripe) { g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = BCOL[n]; g.fillRect(x - r, y - r * 0.55, r * 2, r * 1.1); g.restore(); }
  if (n) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r * 0.48, 0, 7); g.fill(); g.font = '800 ' + Math.round(r * 0.75) + 'px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#111'; g.fillText(n, x, y + 1); }
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.4, r * 0.22, 0, 7); g.fill();
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ================================================================ GOLF (9 holes, yards)
function seeded(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PARS = [4, 3, 5, 4, 4, 3, 4, 5, 4];
function makeHole(i) {
  const r = seeded(1000 + i * 77), par = PARS[i];
  const L = par === 3 ? 140 + r() * 60 : par === 4 ? 340 + r() * 90 : 480 + r() * 60;
  const amp = par === 3 ? r() * 10 : 18 + r() * 34, ph = r() * 6, kk = 0.6 + r() * 0.8, w = 34 + r() * 10;
  const cy = x => amp * Math.sin((x / L) * Math.PI * kk + ph) - amp * Math.sin(ph);
  const hole = { i, par, L, cy, w, green: { x: L, y: cy(L), r: 15 }, pin: null, fx0: par === 3 ? L - 30 : 60 + r() * 40, bunkers: [], water: [], trees: [], wind: { a: r() * Math.PI * 2, s: Math.round(r() * 14) }, slope: { x: (r() - 0.5) * 1.2, y: (r() - 0.5) * 1.2 } };
  hole.pin = { x: hole.green.x + (r() - 0.5) * 12, y: hole.green.y + (r() - 0.5) * 12 };
  // sand by the green and in the landing zone
  for (let k = 0; k < 2; k++) { const a = r() * Math.PI * 2; hole.bunkers.push({ x: hole.green.x + Math.cos(a) * 22, y: hole.green.y + Math.sin(a) * 20, rx: 7 + r() * 5, ry: 5 + r() * 4 }); }
  if (par > 3) { const x = L * (0.45 + r() * 0.2); hole.bunkers.push({ x, y: cy(x) + (r() < 0.5 ? -1 : 1) * (w / 2 + 4), rx: 12, ry: 6 }); }
  // water on some holes: across the fairway or down one side
  if (r() < 0.55) { if (par === 3 || r() < 0.4) { const x = par === 3 ? L * 0.5 : L * (0.62 + r() * 0.1); hole.water.push({ x, y: cy(x), rx: 14 + r() * 8, ry: 46 }); } else { const x = L * (0.3 + r() * 0.4), s = r() < 0.5 ? -1 : 1; hole.water.push({ x, y: cy(x) + s * (w / 2 + 22), rx: 40, ry: 16 }); } }
  for (let k = 0; k < 26; k++) { const x = r() * L, s = r() < 0.5 ? -1 : 1, y = cy(x) + s * (w / 2 + 14 + r() * 40); if (Math.hypot(x - hole.green.x, y - hole.green.y) > 30 && x > 15) hole.trees.push({ x, y, r: 4 + r() * 4 }); }
  return hole;
}
const CLUBS = [['DRIVER', 250, 9], ['3 WOOD', 220, 7], ['5 IRON', 180, 6], ['7 IRON', 155, 5], ['9 IRON', 130, 4], ['WEDGE', 100, 3], ['SAND WEDGE', 70, 3]];
const inEll = (e, x, y) => ((x - e.x) / e.rx) ** 2 + ((y - e.y) / e.ry) ** 2 < 1;
function lieAt(h, x, y) {
  if (x < -15 || x > h.L + 45 || Math.abs(y) > 95) return 'out';
  if (h.water.some(e => inEll(e, x, y))) return 'water';
  if (Math.hypot(x - h.green.x, y - h.green.y) < h.green.r) return 'green';
  if (h.bunkers.some(e => inEll(e, x, y))) return 'sand';
  if (x <= 8 && Math.abs(y) < 8) return 'tee';
  if (x >= h.fx0 && x <= h.L && Math.abs(y - h.cy(x)) < h.w / 2) return 'fairway';
  return 'rough';
}
export function playGolf({ level = 'medium', bet = 0 }, onEnd) {
  const holes = PARS.map((_, i) => makeHole(i));
  const cpuMean = { easy: 1.0, medium: 0.35, hard: -0.25 }[level];
  const cpuScore = h => { let v = h.par + cpuMean; for (let k = 0; k < 3; k++) v += rnd(-0.55, 0.55); return Math.max(2, Math.round(v)); };
  const S = { hi: 0, holes, me: [], cpu: holes.map(cpuScore), level, bet, ball: null, strokes: 0, aim: 0, club: 0, phase: 'aim', meter: 0, mdir: 1, pow: 0, acc: 0, fly: null, card: false, msg: '', msgT: 0, over: false, overT: 0, result: null, putt: false, charging: false, prev: null };
  const hole = () => S.holes[S.hi];
  function startHole() {
    const h = hole(); S.ball = { x: 0, y: 0 }; S.prev = { x: 0, y: 0 }; S.strokes = 0; S.phase = 'aim'; S.fly = null; S.putt = false;
    autoAim(); autoClub(); say('HOLE ' + (S.hi + 1) + ' · PAR ' + h.par + ' · ' + Math.round(h.L) + ' YDS', 2.5);
  }
  const say = (m, t = 2) => { S.msg = m; S.msgT = t; };
  const distPin = () => Math.hypot(hole().pin.x - S.ball.x, hole().pin.y - S.ball.y);
  function autoAim() { const h = hole(), b = S.ball; S.aim = Math.atan2(h.pin.y - b.y, h.pin.x - b.x); }
  function autoClub() {
    const lie = lieAt(hole(), S.ball.x, S.ball.y); S.putt = lie === 'green';
    if (S.putt) return;
    const d = distPin(); let c = 0; for (let k = 0; k < CLUBS.length; k++) if (CLUBS[k][1] >= d * 0.98) c = k;   // the shortest club that gets there (driver when nothing does)
    if (lie === 'sand') c = Math.max(c, CLUBS.length - 2); S.club = c;
  }
  function swingDone() {
    const h = hole(), b = S.ball, lie = lieAt(h, b.x, b.y), [, max, spread] = CLUBS[S.club];
    const lieK = lie === 'rough' ? 0.82 : lie === 'sand' ? (S.club === CLUBS.length - 1 ? 0.85 : 0.5) : 1;
    let carry = max * S.pow * lieK, ang = S.aim + (S.acc * spread * Math.PI / 180) * (1 + S.pow * 0.3);
    const wx = Math.cos(h.wind.a) * h.wind.s, wy = Math.sin(h.wind.a) * h.wind.s, kk = carry / 250;
    const ux = Math.cos(ang), uy = Math.sin(ang), along = (wx * ux + wy * uy), cross = (-wx * uy + wy * ux);
    carry += along * 1.1 * kk;
    let tx = b.x + ux * carry - uy * cross * 1.0 * kk, ty = b.y + uy * carry + ux * cross * 1.0 * kk;
    // trees in the way stop it short
    for (const t of h.trees) { const dx = tx - b.x, dy = ty - b.y, L = Math.hypot(dx, dy); if (L < 1) continue; const s = clamp(((t.x - b.x) * dx + (t.y - b.y) * dy) / (L * L), 0.15, 0.95); const px = b.x + dx * s, py = b.y + dy * s; if (Math.hypot(px - t.x, py - t.y) < t.r && Math.random() < 0.7) { tx = px - dx / L * t.r; ty = py - dy / L * t.r; say('OFF THE TREES', 1.6); break; } }
    const land = lieAt(h, tx, ty), rollK = land === 'fairway' ? 0.12 : land === 'green' ? 0.08 : land === 'rough' ? 0.04 : 0;
    const rx = tx + (tx - b.x) * rollK, ry = ty + (ty - b.y) * rollK;
    S.strokes++; S.prev = { x: b.x, y: b.y };
    S.fly = { x0: b.x, y0: b.y, x1: tx, y1: ty, x2: rx, y2: ry, t: 0, dur: 0.6 + Math.min(1.4, carry / 180) };
    S.phase = 'fly';
  }
  function landed() {
    const h = hole(), f = S.fly; S.fly = null;
    let x = f.x2, y = f.y2, lie = lieAt(h, x, y);
    // rolled into water / out? (check the landing point first)
    if (lieAt(h, f.x1, f.y1) === 'water' || lie === 'water') { S.strokes++; say('IN THE WATER! +1', 2); x = S.prev.x; y = S.prev.y; }
    else if (lie === 'out') { S.strokes++; say('OUT OF BOUNDS! +1', 2); x = S.prev.x; y = S.prev.y; }
    else if (lie === 'sand') say('IN THE SAND', 1.4);
    S.ball = { x, y };
    if (Math.hypot(x - h.pin.x, y - h.pin.y) < 0.4) { holed(); return; }
    if (S.strokes >= 10) { say('PICK IT UP', 1.6); S.strokes = 10; holedLate(); return; }
    S.phase = 'aim'; autoAim(); autoClub();
  }
  function holedLate() { S.me[S.hi] = S.strokes; S.card = true; S.cardT = 0.6; }
  function holed() {
    const d = S.strokes - hole().par, name = S.strokes === 1 ? 'HOLE IN ONE!' : { '-3': 'ALBATROSS!', '-2': 'EAGLE!', '-1': 'BIRDIE!', 0: 'PAR', 1: 'BOGEY', 2: 'DOUBLE BOGEY' }[d] || '+' + d;
    say(name, 2.2); S.me[S.hi] = S.strokes; S.phase = 'holed'; S.cardT = 2.2;
  }
  // putting: real roll on the green with a little slope
  function putt(power) {
    const v = 2 + power * 17, h = hole(); S.strokes++; S.prev = { x: S.ball.x, y: S.ball.y };
    S.roll = { x: S.ball.x, y: S.ball.y, vx: Math.cos(S.aim) * v, vy: Math.sin(S.aim) * v }; S.phase = 'roll'; void h;
  }
  function rollStep(dt) {
    const r = S.roll, h = hole();
    for (let k = 0; k < 6; k++) {
      const d = dt / 6; r.vx += h.slope.x * d; r.vy += h.slope.y * d;
      const sp = Math.hypot(r.vx, r.vy), ns = Math.max(0, sp - 6.5 * d); if (sp > 0) { r.vx *= ns / sp; r.vy *= ns / sp; }
      r.x += r.vx * d; r.y += r.vy * d;
      if (Math.hypot(r.x - h.pin.x, r.y - h.pin.y) < 0.36 && ns < 6) { S.ball = { x: h.pin.x, y: h.pin.y }; S.roll = null; holed(); return; }
      if (ns < 0.15) break;
    }
    if (Math.hypot(r.vx, r.vy) < 0.15) { S.ball = { x: r.x, y: r.y }; S.roll = null; const lie = lieAt(h, r.x, r.y); if (lie === 'water' || lie === 'out') { S.strokes++; say('+1', 1.4); S.ball = S.prev; } if (S.strokes >= 10) { holedLate(); return; } S.phase = 'aim'; autoAim(); autoClub(); }
  }
  function nextHole() {
    S.card = false;
    if (S.hi >= 8) { const me = S.me.reduce((a, b) => a + b, 0), cp = S.cpu.reduce((a, b) => a + b, 0); S.over = true; S.overT = 4.5; S.result = { win: me < cp, tie: me === cp, bet: S.bet, score: me, par: 36 }; say(me < cp ? 'YOU WIN THE ROUND ' + me + ' TO ' + cp : me === cp ? 'TIED AT ' + me + '. BET PUSHED' : 'THE COMPUTER WINS ' + cp + ' TO ' + me, 9); S.card = true; return; }
    S.hi++; startHole();
  }
  // swing meter: tap 1 starts, tap 2 sets power, tap 3 sets accuracy (near the line = straight)
  function tap() {
    if (S.card) { if (!S.over && S.cardT <= 0) nextHole(); return; }
    if (S.putt) return;
    if (S.phase === 'aim') { S.phase = 'power'; S.meter = 0; S.mdir = 1; }
    else if (S.phase === 'power') { S.pow = clamp(S.meter, 0.05, 1); S.phase = 'acc'; S.mdir = -1; }
    else if (S.phase === 'acc') { S.acc = clamp(S.meter / 0.12, -1, 1); swingDone(); }
  }
  // view: whole hole (or the green, zoomed, while putting)
  const view = () => {
    const h = hole();
    if (S.putt && !S.fly) { const k = 22, cx = (h.green.x + S.ball.x) / 2, cy = (h.green.y + S.ball.y) / 2; return { k, ox: W / 2 - cx * k, oy: 470 - cy * k }; }
    const k = Math.min(1360 / (h.L + 60), 560 / 190); return { k, ox: 90 + 15 * k, oy: 410 };
  };
  const toS = (v, x, y) => [v.ox + x * v.k, v.oy + y * v.k];
  const gm = {
    S,
    get over() { return S.over; }, get overT() { return S.overT; }, set overT(v) { S.overT = v; }, get result() { return S.result; }, set result(v) { S.result = v; },
    update(dt, p) {
      S.msgT = Math.max(0, S.msgT - dt);
      if (S.cardT > 0) { S.cardT -= dt; if (S.phase === 'holed' && S.cardT <= 0) { S.card = true; S.cardT = 0.5; S.phase = 'card'; } }
      if (S.card) { if (p && p.pressed(0)) tap(); return; }
      if (S.phase === 'fly') { const f = S.fly; f.t += dt / f.dur; if (f.t >= 1) landed(); return; }
      if (S.phase === 'roll') { rollStep(dt); return; }
      if (S.phase === 'power' || S.phase === 'acc') {
        S.meter += S.mdir * dt / 1.05;
        if (S.phase === 'power' && S.meter >= 1) { S.meter = 1; S.pow = 1; S.phase = 'acc'; S.mdir = -1; }
        if (S.phase === 'acc' && S.meter < -0.2) { S.acc = (Math.random() < 0.5 ? -1 : 1); swingDone(); }
      }
      // aiming + clubs
      if (S.phase === 'aim') {
        const fine = K.ShiftLeft || K.ShiftRight ? 0.15 : 0.9;
        if (K.ArrowLeft || K.KeyA) S.aim -= dt * fine; if (K.ArrowRight || K.KeyD) S.aim += dt * fine;
        if (p) { S.aim += p.lx * dt * 0.9 + p.rx * dt * 0.2; if (!S.putt && p.pressed(4)) S.club = Math.max(0, S.club - 1); if (!S.putt && p.pressed(5)) S.club = Math.min(CLUBS.length - 1, S.club + 1); }
        if (S.putt) {
          const hold = K.Space || K.Enter || (p && p.now[0]) || S.pHold;
          if (hold) { S.charging = true; S.meter += S.mdir * dt / 1.1; if (S.meter > 1) { S.meter = 1; S.mdir = -1; } if (S.meter < 0) { S.meter = 0; S.mdir = 1; } }
          else if (S.charging) { S.charging = false; putt(S.meter); S.meter = 0; S.mdir = 1; }
          return;
        }
      }
      if (p && p.pressed(0)) tap();
    },
    key(code) { if (code === 'Space' || code === 'Enter') { if (!S.putt || S.card) tap(); } if (code === 'KeyQ' && !S.putt) S.club = Math.max(0, S.club - 1); if (code === 'KeyE' && !S.putt) S.club = Math.min(CLUBS.length - 1, S.club + 1); },
    down(x, y) {
      if (S.card) { tap(); return; }
      // buttons: club (bottom left), SWING / PUTT (bottom right)
      if (x > 1300 && y > 720) { if (S.putt) { if (S.phase === 'aim') { S.pHold = true; S.meter = 0; S.mdir = 1; } } else tap(); return; }
      if (x < 330 && y > 760 && !S.putt && S.phase === 'aim') { S.club = x < 165 ? Math.max(0, S.club - 1) : Math.min(CLUBS.length - 1, S.club + 1); return; }
      if (S.phase === 'aim') { const v = view(), [bx, by] = toS(v, S.ball.x, S.ball.y); S.aim = Math.atan2(y - by, x - bx); S.aiming = true; }
    },
    move(x, y, down) { if (down && S.aiming && S.phase === 'aim') { const v = view(), [bx, by] = toS(v, S.ball.x, S.ball.y); S.aim = Math.atan2(y - by, x - bx); } },
    up() { S.aiming = false; if (S.pHold) S.pHold = false; },
    draw(g) {
      const h = hole(), v = view(), k = v.k;
      g.fillStyle = '#2a6a2a'; g.fillRect(0, 0, W, H);   // rough
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 400; i++) g.fillRect((i * 97) % W, (i * 57) % H, 3, 3);
      // fairway
      g.strokeStyle = '#4aa84a'; g.lineCap = 'round'; g.lineWidth = h.w * k; g.beginPath();
      for (let x = h.fx0; x <= h.L; x += 4) { const [sx, sy] = toS(v, x, h.cy(x)); x === h.fx0 ? g.moveTo(sx, sy) : g.lineTo(sx, sy); } g.stroke(); g.lineCap = 'butt';
      // tee
      { const [sx, sy] = toS(v, 0, 0); g.fillStyle = '#5ac85a'; g.fillRect(sx - 8 * k, sy - 6 * k, 16 * k, 12 * k); }
      for (const e of h.water) { const [sx, sy] = toS(v, e.x, e.y); g.fillStyle = '#2a7ad0'; g.beginPath(); g.ellipse(sx, sy, e.rx * k, e.ry * k, 0, 0, 7); g.fill(); g.strokeStyle = '#6ab0f0'; g.lineWidth = 2; g.stroke(); }
      for (const e of h.bunkers) { const [sx, sy] = toS(v, e.x, e.y); g.fillStyle = '#e8d8a0'; g.beginPath(); g.ellipse(sx, sy, e.rx * k, e.ry * k, 0, 0, 7); g.fill(); }
      { const [sx, sy] = toS(v, h.green.x, h.green.y); g.fillStyle = '#6ad86a'; g.beginPath(); g.arc(sx, sy, h.green.r * k, 0, 7); g.fill(); g.strokeStyle = '#3a983a'; g.lineWidth = 2; g.stroke(); }
      for (const t of h.trees) { const [sx, sy] = toS(v, t.x, t.y); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(sx + 4, sy + 5, t.r * k, 0, 7); g.fill(); g.fillStyle = '#1a4a1a'; g.beginPath(); g.arc(sx, sy, t.r * k, 0, 7); g.fill(); g.fillStyle = '#2a6a2a'; g.beginPath(); g.arc(sx - t.r * k * 0.3, sy - t.r * k * 0.3, t.r * k * 0.5, 0, 7); g.fill(); }
      // pin + cup
      { const [sx, sy] = toS(v, h.pin.x, h.pin.y); g.fillStyle = '#111'; g.beginPath(); g.arc(sx, sy, Math.max(3, 0.3 * k), 0, 7); g.fill(); g.strokeStyle = '#eee'; g.lineWidth = 3; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy - 46); g.stroke(); g.fillStyle = '#ff3a3a'; g.beginPath(); g.moveTo(sx, sy - 46); g.lineTo(sx + 26, sy - 38); g.lineTo(sx, sy - 30); g.fill(); }
      // aim line: where a full swing lands (no wind)
      if ((S.phase === 'aim' || S.phase === 'power' || S.phase === 'acc') && !S.card) {
        const [bx, by] = toS(v, S.ball.x, S.ball.y), reach = S.putt ? 14 : CLUBS[S.club][1] * (lieAt(h, S.ball.x, S.ball.y) === 'rough' ? 0.82 : 1);
        const ex = S.ball.x + Math.cos(S.aim) * reach, ey = S.ball.y + Math.sin(S.aim) * reach, [sx, sy] = toS(v, ex, ey);
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(bx, by); g.lineTo(sx, sy); g.stroke(); g.setLineDash([]);
        if (!S.putt) { g.strokeStyle = '#ffd23a'; g.lineWidth = 3; g.beginPath(); g.arc(sx, sy, 10, 0, 7); g.stroke(); }
      }
      // the ball (flying: shadow on the ground + ball up in the air)
      let bx, by, lift = 0;
      if (S.fly) { const f = S.fly, t = f.t, tt = Math.min(1, t * 1.15); const x = t < 0.87 ? f.x0 + (f.x1 - f.x0) * tt : f.x1 + (f.x2 - f.x1) * ((t - 0.87) / 0.13), y = t < 0.87 ? f.y0 + (f.y1 - f.y0) * tt : f.y1 + (f.y2 - f.y1) * ((t - 0.87) / 0.13); [bx, by] = toS(v, x, y); lift = Math.sin(Math.min(1, tt) * Math.PI) * 60 * Math.min(1, Math.hypot(f.x1 - f.x0, f.y1 - f.y0) / 150); }
      else if (S.roll) [bx, by] = toS(v, S.roll.x, S.roll.y); else [bx, by] = toS(v, S.ball.x, S.ball.y);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(bx + 2, by + 2, 6, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by - lift, 6 + lift * 0.06, 0, 7); g.fill(); g.strokeStyle = '#888'; g.lineWidth = 1; g.stroke();
      // the HUD: hole, strokes, wind, club, swing meter
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, W, 64);
      text('HOLE ' + (S.hi + 1) + ' · PAR ' + h.par + ' · STROKE ' + (S.strokes + 1), 24, 32, 30, '#fff');
      text(Math.round(distPin()) + ' YDS TO PIN · ' + lieAt(h, S.ball.x, S.ball.y).toUpperCase(), W / 2, 32, 28, '#ffd23a', 'center');
      const tot = S.me.reduce((a, b) => a + (b || 0), 0), parSoFar = S.holes.slice(0, S.me.length).reduce((a, b) => a + b.par, 0), rel = tot - parSoFar;
      text('YOU ' + (S.me.length ? (rel === 0 ? 'E' : (rel > 0 ? '+' : '') + rel) : 'E') + (S.bet ? ' · BET $' + S.bet.toLocaleString() : ''), W - 110, 32, 28, '#7dff8a', 'right');
      // wind arrow
      { const cx = 1520, cy = 120; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(cx, cy, 44, 0, 7); g.fill(); g.save(); g.translate(cx, cy); g.rotate(h.wind.a); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(-24, 0); g.lineTo(22, 0); g.lineTo(12, -9); g.moveTo(22, 0); g.lineTo(12, 9); g.stroke(); g.restore(); text(h.wind.s + ' MPH', cx, cy + 62, 22, '#fff', 'center'); }
      if (S.putt) { const cx = 1520, cy = 250; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill(); g.save(); g.translate(cx, cy); g.rotate(Math.atan2(h.slope.y, h.slope.x)); g.strokeStyle = '#9ae89a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-16, 0); g.lineTo(16, 0); g.lineTo(8, -7); g.moveTo(16, 0); g.lineTo(8, 7); g.stroke(); g.restore(); text('SLOPE', cx, cy + 50, 20, '#9ae89a', 'center'); }
      // club picker + swing button
      if (!S.putt) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(20, 770, 310, 100); text('◀', 50, 820, 40, '#fff', 'center'); text('▶', 300, 820, 40, '#fff', 'center'); text(CLUBS[S.club][0], 175, 805, 30, '#ffd23a', 'center'); text(CLUBS[S.club][1] + ' YDS', 175, 840, 22, '#c8cce0', 'center'); }
      g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(1500, 790, 72, 0, 7); g.fill(); g.strokeStyle = '#ffd23a'; g.lineWidth = 4; g.stroke();
      text(S.putt ? 'PUTT' : S.phase === 'aim' ? 'SWING' : S.phase === 'power' ? 'POWER' : 'AIM!', 1500, 790, 32, '#fff', 'center');
      // meter
      if (S.putt || S.phase === 'power' || S.phase === 'acc') {
        const mx = 520, my = 820, mw = 560, z = mx + mw * 0.14;
        g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(mx - 6, my - 26, mw + 12, 52);
        g.fillStyle = '#2a2a34'; g.fillRect(mx, my - 20, mw, 40);
        if (!S.putt) { g.fillStyle = 'rgba(122,255,138,.35)'; g.fillRect(z - mw * 0.03, my - 20, mw * 0.06, 40); g.fillStyle = '#fff'; g.fillRect(z - 1, my - 24, 2, 48); }
        const pos = S.putt ? mx + mw * S.meter : z + (mw - (z - mx)) * Math.max(0, S.meter) + (S.meter < 0 ? S.meter * mw * 0.7 : 0);
        if (S.phase === 'acc' && !S.putt) { g.fillStyle = 'rgba(255,210,58,.5)'; g.fillRect(z, my - 20, (mw - (z - mx)) * S.pow, 40); }
        g.fillStyle = S.putt ? '#9ae89a' : '#ffd23a'; g.fillRect(pos - 4, my - 28, 8, 56);
      }
      const hint = S.card ? '' : S.putt ? 'DRAG TO AIM · HOLD PUTT (SPACE / CROSS) AND LET GO' : 'DRAG TO AIM · TAP SWING 3 TIMES: START, POWER, STRAIGHT ON THE LINE · Q/E OR L1/R1 CLUBS';
      text(hint, W / 2, 884, 20, 'rgba(255,255,255,.75)', 'center', 700);
      if (S.msgT > 0 && !S.card) banner(S.msg, '#fff', 140, 36);
      if (S.card) scorecard(g);
    },
  };
  function scorecard(g) {
    g.fillStyle = 'rgba(4,6,14,.88)'; g.fillRect(0, 0, W, H);
    text('SCORECARD', W / 2, 150, 54, '#fff', 'center');
    const x0 = 230, cw = 110, rows = [['HOLE', i => i + 1], ['PAR', i => S.holes[i].par], ['YOU', i => S.me[i] != null ? S.me[i] : '-'], ['COMPUTER', i => i < S.me.length ? S.cpu[i] : '-']];
    rows.forEach(([lab, f], r) => {
      const y = 260 + r * 80; text(lab, x0 - 20, y, 30, r === 2 ? '#7dff8a' : r === 3 ? '#ff8a8a' : '#c8cce0', 'right');
      for (let i = 0; i < 9; i++) text(String(f(i)), x0 + 40 + i * cw, y, 34, '#fff', 'center');
      const tot = r === 0 ? 'TOT' : r === 1 ? 36 : r === 2 ? S.me.reduce((a, b) => a + b, 0) : S.cpu.slice(0, S.me.length).reduce((a, b) => a + b, 0);
      text(String(tot), x0 + 40 + 9 * cw + 30, y, 34, '#ffd23a', 'center');
    });
    if (S.over) banner(S.msg, S.result.win ? '#7dff8a' : S.result.tie ? '#ffd23a' : '#ff6a6a', 650, 44);
    else text('TAP / SPACE / CROSS FOR THE NEXT HOLE', W / 2, 700, 30, '#ffd23a', 'center');
  }
  startHole();
  open(gm, onEnd);
}
export const miniOn = () => !!box;
