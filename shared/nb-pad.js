/* NB-PAD START v1 — Neon Bread Arcade touch controller + phone layout.
   Canonical copy: LogicNerds/neonbread/shared/nb-pad.js. Each game inlines this block
   (tools/inject-nb-pad.py) so every game stays one self-contained file.

   One control layout in every game, upright and sideways:
     left column: move stick | middle: PAUSE | right column: 4-button diamond (PS5 face-button
     positions: tri top, cir right, crs bottom, sq left) over a right stick.
   Slots a game doesn't use are shown dimmed.

   Phone layouts (touch devices only):
     sideways + controls showing: the game sits between the two control columns.
     upright + controls showing ("handheld"): HUD strip on top, the 16:9 picture under it at full
       width, the control panel filling the rest.
     upright, no controls (menus): the stage becomes a tall portrait page (menuW wide) so menus use
       the full screen height; the game canvas is shown whole ("contain") behind them.

   Stage games:  NBPad.init({ stage:'stage', canvas:'game', W0:1920, H0:1080, menuW:1080,
                              theme:{a:'#39ff6a', b:'#ff4bd8'}, hud:{ rows:[[{x,y,w,h}, ...], ...], kMax },
                              onTouch(), pause() })
   Fluid games (GTA): NBPad.init({ fluid:true, onLayout(info), stripH(), ... }) — the game sizes itself.
   font: optional font-family for the pad (defaults to the page's).
   Controls: NBPad.set({ left:{down,move,up}, right:{down,move,up}|null,
                         btns:{ tri:{label,down,up,alt}|null, cir, crs, sq } })
             (locked:true shows the label dimmed and ignores presses)
             sticks get v = {x,y,m} (x,y clamped to the unit circle, m = length); up(v, tapped).
   NBPad.show(on) shows/hides the controls (and switches the phone layout).
   HUD strip: in the game's render, if (L = NBPad.hudLayer()) draw the HUD into L instead of the main
   context, then NBPad.hudFlush(mainCtx): the listed regions go to the strip, the rest is drawn back. */
(function () {
  'use strict';
  if (window.NBPad) return;
  const D = document;
  const isCoarse = () => window.matchMedia('(pointer: coarse)').matches;
  const COL_MIN = 150, PANEL_MIN = 290;
  const SLOTS = ['tri', 'cir', 'crs', 'sq'];

  const st = {
    cfg: null, ctl: { left: null, right: null, btns: {} }, shown: false,
    info: { mode: 'desk', s: 1, sw: 1920, sh: 1080, stripH: 0 },
    layer: null, lctx: null, rows: null, ks: [],
  };
  let root, colL, colR, lStick, rStick, pauseB, strip, sctx, probe;
  const btnEl = {};

  // ------------------------------------------------------------------ DOM + CSS
  const CSS = `
#nbpad{position:fixed;inset:0;z-index:10;display:none;pointer-events:none;font-family:inherit}
#nbpad.on{display:block}
#nbpad .nbp-col{position:absolute;pointer-events:none}
#nbpad .nbp-stick{position:absolute;pointer-events:auto;touch-action:none}
#nbpad .nbp-stick .nbp-base{position:absolute;inset:6%;border-radius:50%;border:3px solid var(--nbp-a);background:radial-gradient(circle,rgba(0,0,0,.35) 0%,rgba(0,0,0,.2) 60%,var(--nbp-a2) 100%);box-shadow:0 0 14px var(--nbp-a2)}
#nbpad .nbp-stick .nbp-knob{position:absolute;left:50%;top:50%;width:38%;height:38%;margin:-19% 0 0 -19%;border-radius:50%;background:var(--nbp-a);opacity:.85;pointer-events:none;box-shadow:0 0 12px var(--nbp-a)}
#nbpad .nbp-stick.down .nbp-base{background:radial-gradient(circle,rgba(0,0,0,.35) 0%,var(--nbp-a2) 100%)}
#nbpad .nbp-b{position:absolute;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.35;border:3px solid var(--nbp-a);border-radius:12px;background:rgba(0,0,0,.35);color:var(--nbp-a);font-family:inherit;white-space:nowrap;user-select:none;-webkit-user-select:none}
#nbpad .nbp-b.alt{border-color:var(--nbp-b);color:var(--nbp-b)}
#nbpad .nbp-b.down{background:var(--nbp-a);color:#000}
#nbpad .nbp-b.alt.down{background:var(--nbp-b);color:#000}
#nbpad .nbp-b.lit{background:var(--nbp-b);color:#000;border-color:var(--nbp-b)}
#nbpad .off{opacity:.2;pointer-events:none}
#nbpad .off .nbp-knob{display:none}
#nbpad #nbpPause{border-radius:8px}
#nbpStrip{position:fixed;left:0;top:0;z-index:9;display:none;background:#000;border-bottom:2px solid var(--nbp-a);image-rendering:pixelated}
#nbpStrip.on{display:block}
/* phone held upright, menus: end screens stack instead of sitting side by side */
body.nbp-pmenu .screen.side{flex-direction:column;gap:40px}
body.nbp-pmenu .screen.side .sideL{min-width:0}
body.nbp-pmenu .screen.side .sideR{max-width:100%}
/* "turn your phone sideways" tip on title screens: phones held upright only */
.nbp-tip{display:none}
body.nbp-port .nbp-tip{display:block}`;

  function el(tag, id, cls, parent) {
    const e = D.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; (parent || D.body).appendChild(e); return e;
  }
  function build() {
    const s = D.createElement('style'); s.id = 'nbpad-css'; s.textContent = CSS; D.head.appendChild(s);
    root = el('div', 'nbpad');
    colL = el('div', 'nbpColL', 'nbp-col', root);
    colR = el('div', 'nbpColR', 'nbp-col', root);
    lStick = mkStick('nbpL', root);
    rStick = mkStick('nbpR', root);
    SLOTS.forEach(k => { btnEl[k] = el('div', 'nbpB_' + k, 'nbp-b', root); bindBtn(k); });
    pauseB = el('div', 'nbpPause', 'nbp-b', root); pauseB.textContent = 'II';
    bindPress(pauseB, () => { st.cfg.pause && st.cfg.pause(); }, null);
    strip = el('canvas', 'nbpStrip'); sctx = strip.getContext('2d');
    probe = el('div', 'nbpProbe');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  }
  function safe() {
    const cs = getComputedStyle(probe);
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  function touched() { try { st.cfg.onTouch && st.cfg.onTouch(); } catch (e) { } }

  // ------------------------------------------------------------------ buttons
  const held = {};   // element id -> pointerId
  function bindPress(e, down, up) {
    e.addEventListener('pointerdown', ev => {
      ev.preventDefault(); try { e.setPointerCapture(ev.pointerId); } catch (x) { }
      held[e.id] = ev.pointerId; e.classList.add('down'); touched(); down && down();
    });
    const end = ev => {
      if (held[e.id] !== ev.pointerId) return; delete held[e.id]; e.classList.remove('down'); up && up();
    };
    e.addEventListener('pointerup', end); e.addEventListener('pointercancel', end); e.addEventListener('lostpointercapture', end);
  }
  function bindBtn(k) {
    const e = btnEl[k];
    bindPress(e, () => { const b = st.ctl.btns[k]; b && b.down && b.down(); }, () => { const b = st.ctl.btns[k]; b && b.up && b.up(); });
  }

  // ------------------------------------------------------------------ sticks
  function mkStick(id, parent) {
    const e = el('div', id, 'nbp-stick', parent);
    el('div', null, 'nbp-base', e);
    const knob = el('div', null, 'nbp-knob', e);
    const side = id === 'nbpL' ? 'left' : 'right';
    let ptr = null, t0 = 0, maxM = 0, v = { x: 0, y: 0, m: 0 };
    const calc = ev => {
      const r = e.getBoundingClientRect(), R = r.width * 0.36;
      let x = (ev.clientX - (r.left + r.width / 2)) / R, y = (ev.clientY - (r.top + r.height / 2)) / R;
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      v = { x, y, m: Math.min(1, m) }; maxM = Math.max(maxM, v.m);
      knob.style.transform = `translate(${x * R}px,${y * R}px)`;
      return v;
    };
    e.addEventListener('pointerdown', ev => {
      if (ptr !== null) return;
      ev.preventDefault(); try { e.setPointerCapture(ev.pointerId); } catch (x) { }
      ptr = ev.pointerId; t0 = performance.now(); maxM = 0; e.classList.add('down'); touched();
      // a stick with no down handler gets a move straight away, so a thumb that lands off-centre and holds still still moves
      const c = st.ctl[side]; calc(ev); if (c) { if (c.down) c.down(v); else if (c.move) c.move(v); }
    });
    e.addEventListener('pointermove', ev => {
      if (ev.pointerId !== ptr) return; const c = st.ctl[side]; calc(ev); c && c.move && c.move(v);
    });
    const end = ev => {
      if (ev.pointerId !== ptr) return; ptr = null; e.classList.remove('down');
      knob.style.transform = '';
      const tapped = performance.now() - t0 < 260 && maxM < 0.4;
      const c = st.ctl[side]; const last = v; v = { x: 0, y: 0, m: 0 };
      // letting go always re-centres: a stick with no up handler gets a zero move, so nothing keeps going
      if (c) { if (c.up) c.up(last, tapped); else if (c.move) c.move({ x: 0, y: 0, m: 0 }); }
    };
    e.addEventListener('pointerup', end); e.addEventListener('pointercancel', end); e.addEventListener('lostpointercapture', end);
    e._release = () => { if (ptr === null) return; const p = ptr; ptr = null; e.classList.remove('down'); knob.style.transform = ''; v = { x: 0, y: 0, m: 0 }; try { e.releasePointerCapture(p); } catch (x) { } };
    return e;
  }

  // ------------------------------------------------------------------ controls config
  function set(ctl) {
    if ('left' in ctl) st.ctl.left = ctl.left;
    if ('right' in ctl) st.ctl.right = ctl.right;
    if (ctl.btns) {
      // a button whose action changes mid-press must not keep a stale "down"
      SLOTS.forEach(k => {
        if (!(k in ctl.btns)) return;
        const e = btnEl[k], old = st.ctl.btns[k];
        if (held[e.id] !== undefined && old !== ctl.btns[k]) { delete held[e.id]; e.classList.remove('down'); try { old && old.up && old.up(); } catch (x) { } }
        st.ctl.btns[k] = ctl.btns[k];
      });
    }
    paint();
  }
  function paint() {
    lStick.classList.toggle('off', !st.ctl.left);
    rStick.classList.toggle('off', !st.ctl.right);
    SLOTS.forEach(k => {
      const b = st.ctl.btns[k], e = btnEl[k];
      e.classList.toggle('off', !b || !!b.locked); e.classList.toggle('alt', !!(b && b.alt));
      e.innerHTML = b ? b.label : '';
    });
    fitLabels();
  }
  function lit(slot, on) { const e = btnEl[slot]; if (e) e.classList.toggle('lit', !!on); }
  function fitLabels() {
    SLOTS.concat(['pause']).forEach(k => {
      const e = k === 'pause' ? pauseB : btnEl[k]; const w = parseFloat(e.style.width) || 0, h = parseFloat(e.style.height) || 0;
      if (!w) return;
      const lines = (e.innerHTML || '').split(/<br\s*\/?>/i).map(s => s.replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, 'x'));
      const n = Math.max(1, ...lines.map(s => s.length)), rows = Math.max(1, lines.length);
      e.style.fontSize = Math.max(6, Math.min(h * 0.34 / rows * 1.15, (w - 10) / n, 15)).toFixed(1) + 'px';
    });
  }
  function release() {
    if (!root) return;
    lStick._release(); rStick._release();
    for (const id in held) { const e = D.getElementById(id); if (e) e.classList.remove('down'); delete held[id]; }
    const L = st.ctl.left, R = st.ctl.right, z = { x: 0, y: 0, m: 0 };
    try { L && L.move && L.move(z); } catch (e) { }
    try { R && R.cancel && R.cancel(); } catch (e) { }
  }

  // ------------------------------------------------------------------ layout
  function place(e, x, y, w, h) { e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.width = w + 'px'; e.style.height = h + 'px'; }
  // left column: move stick. right column: diamond over the right stick. Both sticks share a centre line.
  function placeCols(L, R, portrait) {
    place(colL, L.x, L.y, L.w, L.h); place(colR, R.x, R.y, R.w, R.h);
    const Dm = Math.min(R.w * 0.96, R.h * (portrait ? 0.5 : 0.47));
    const bw = Dm * 0.47, bh = Dm * 0.3;
    const stick = Math.min(R.w * 0.92, R.h - Dm - (portrait ? 26 : 14), portrait ? 190 : 150);
    const gap = portrait ? Math.max(14, (R.h - Dm - stick) * 0.3) : Math.max(8, (R.h - Dm - stick) * 0.4);
    const top = R.y + (R.h - Dm - gap - stick) / 2;
    const dx = R.x + (R.w - Dm) / 2, dy = top;
    place(btnEl.tri, dx + (Dm - bw) / 2, dy, bw, bh);
    place(btnEl.sq, dx, dy + (Dm - bh) / 2, bw, bh);
    place(btnEl.cir, dx + Dm - bw, dy + (Dm - bh) / 2, bw, bh);
    place(btnEl.crs, dx + (Dm - bw) / 2, dy + Dm - bh, bw, bh);
    const sy = top + Dm + gap;
    place(rStick, R.x + (R.w - stick) / 2, sy, stick, stick);
    const ls = Math.min(L.w * 0.95, portrait ? 200 : 160, L.h);
    const cy = Math.min(sy + stick / 2, L.y + L.h - ls / 2);
    place(lStick, L.x + (L.w - ls) / 2, cy - ls / 2, ls, ls);
  }
  function layout() {
    const c = st.cfg; if (!c) return st.info;
    const vw = window.innerWidth, vh = window.innerHeight, sf = safe();
    const coarse = isCoarse(), port = vh > vw * 1.02, padOn = st.shown && coarse;
    const mode = !coarse ? 'desk' : port ? (padOn ? 'pplay' : 'pmenu') : (padOn ? 'land' : 'lmenu');
    const W0 = c.W0 || 1920, H0 = c.H0 || 1080;
    const info = { mode, vw, vh, safe: sf, coarse, port, padOn, s: 1, sw: W0, sh: H0, stripH: 0, rect: null };
    D.body.classList.toggle('nbp-port', coarse && port);
    D.body.classList.toggle('nbp-pplay', mode === 'pplay');
    D.body.classList.toggle('nbp-pmenu', mode === 'pmenu');
    D.body.classList.toggle('nbp-land', mode === 'land');
    let rect;
    if (mode === 'pplay') {
      let stripH = c.fluid ? (c.stripH ? c.stripH(vw) : 0) : stripHeight(vw);
      // short phones: the strip shrinks so the controls keep at least PANEL_MIN under the picture
      const room = vh - sf.t - vw * H0 / W0 - PANEL_MIN - Math.max(10, sf.b);
      if (!c.fluid && st.rows && stripH > room && room > 30) { const f = room / stripH; st.ks = st.ks.map(k => k * f); stripH = Math.floor(room); }
      info.stripH = stripH;
      rect = { x: 0, y: sf.t + stripH, w: vw, h: vw * H0 / W0 };
      info.s = vw / W0;
      // control panel: everything under the picture
      const py = rect.y + rect.h + 6, ph = vh - py - Math.max(10, sf.b);
      const cw = vw * 0.42;
      placeCols({ x: Math.max(4, sf.l), y: py, w: cw, h: ph }, { x: vw - cw - Math.max(4, sf.r), y: py, w: cw, h: ph }, true);
      const pw = Math.min(64, vw * 0.15), phh = 30;
      place(pauseB, (vw - pw) / 2, py + ph / 2 - phh / 2, pw, phh);
      strip.classList.toggle('on', !c.fluid && !!st.rows);
      if (!c.fluid && st.rows) sizeStrip(vw, stripH, sf.t);
    } else {
      strip.classList.remove('on');
      if (mode === 'land') {
        const s = Math.min((vw - 2 * COL_MIN) / W0, vh / H0), w = W0 * s, h = H0 * s;
        rect = { x: (vw - w) / 2, y: (vh - h) / 2, w, h }; info.s = s;
        const cw = rect.x;
        placeCols({ x: Math.max(4, sf.l), y: Math.max(8, sf.t), w: cw - Math.max(4, sf.l) - 4, h: vh - Math.max(8, sf.t) - Math.max(10, sf.b) },
          { x: vw - cw + 4, y: Math.max(8, sf.t), w: cw - Math.max(4, sf.r) - 8, h: vh - Math.max(8, sf.t) - Math.max(10, sf.b) }, false);
        // stage games are letterboxed, so pause sits in the bar above the picture; a fluid game fills the
        // height, so its pause goes to the bottom edge instead (clear of the top HUD)
        const pw = 64, phh = 28;
        place(pauseB, (vw - pw) / 2, c.fluid ? vh - phh - Math.max(6, sf.b) : Math.max(4, sf.t), pw, phh);
      } else if (mode === 'pmenu' && !c.fluid) {
        const Wm = c.menuW || 1080, Hm = Math.round(Wm * vh / vw);
        info.sw = Wm; info.sh = Hm; info.s = vw / Wm;
        rect = { x: 0, y: 0, w: vw, h: vh };
      } else {
        const s = Math.min(vw / W0, vh / H0), w = W0 * s, h = H0 * s;
        rect = { x: (vw - w) / 2, y: (vh - h) / 2, w, h }; info.s = s;
      }
    }
    info.rect = rect;
    if (!c.fluid) applyStage(info, W0, H0);
    st.info = info;
    fitLabels();
    try { c.onLayout && c.onLayout(info); } catch (e) { console.error(e); }
    window.dispatchEvent(new Event('nbpadlayout'));
    return info;
  }
  function applyStage(info, W0, H0) {
    const stage = D.getElementById(st.cfg.stage || 'stage'), cv = D.getElementById(st.cfg.canvas || 'game');
    if (!stage) return;
    const r = info.rect;
    stage.style.left = r.x + 'px'; stage.style.top = r.y + 'px';
    stage.style.width = info.sw + 'px'; stage.style.height = info.sh + 'px';
    stage.style.transformOrigin = '0 0';
    stage.style.transform = `scale(${info.s})`;
    if (!cv) return;
    if (info.mode === 'pmenu') {
      const k = info.sw / W0, h = H0 * k;
      cv.style.position = 'absolute'; cv.style.left = '0px'; cv.style.top = ((info.sh - h) / 2) + 'px';
      cv.style.width = info.sw + 'px'; cv.style.height = h + 'px';
    } else { cv.style.position = ''; cv.style.left = ''; cv.style.top = ''; cv.style.width = ''; cv.style.height = ''; }
  }

  // ------------------------------------------------------------------ HUD strip
  const STRIP_PAD = 6, ROW_GAP = 4, GAPV = 30;
  // every row is scaled to fit the width, but no row gets bigger than the tightest normal row, so text
  // sizes match; a row holding a region marked wide:true (e.g. a full-width party bar) just fits itself
  const rowW = row => row.reduce((a, r) => a + r.w, 0) + (row.length - 1) * GAPV;
  const isWide = row => row.some(r => r.wide);
  function rowScales(vw) {
    const fit = row => (vw - 2 * STRIP_PAD) / rowW(row);
    let K = Infinity; st.rows.forEach(row => { if (!isWide(row)) K = Math.min(K, fit(row)); });
    if (K === Infinity) K = 1;
    if (st.cfg.hud && st.cfg.hud.kMax) K = Math.min(K, st.cfg.hud.kMax * vw / 390);
    return st.rows.map(row => Math.min(K, fit(row)));
  }
  function stripHeight(vw) {
    if (!st.rows) return 0;
    const ks = rowScales(vw); st.ks = ks;
    return Math.ceil(st.rows.reduce((a, row, i) => a + Math.max(...row.map(r => r.h)) * ks[i], 0) + (st.rows.length - 1) * ROW_GAP + 2 * STRIP_PAD + 2);
  }
  function sizeStrip(vw, h, top) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    strip.style.top = '0px'; strip.style.width = vw + 'px'; strip.style.height = (h + top) + 'px';
    const W = Math.round(vw * dpr), H = Math.round((h + top) * dpr);
    if (strip.width !== W || strip.height !== H) { strip.width = W; strip.height = H; }
    st.stripTop = top; st.dpr = dpr;
  }
  function hudLayer() {
    if (st.info.mode !== 'pplay' || !st.rows || !st.cfg || st.cfg.fluid) return null;
    const W0 = st.cfg.W0 || 1920, H0 = st.cfg.H0 || 1080;
    if (!st.layer) { st.layer = D.createElement('canvas'); st.layer.width = W0; st.layer.height = H0; st.lctx = st.layer.getContext('2d'); }
    st.lctx.setTransform(1, 0, 0, 1, 0, 0); st.lctx.clearRect(0, 0, W0, H0);
    return st.lctx;
  }
  function hudFlush(main) {
    if (!st.layer) return;
    const vw = st.info.vw, dpr = st.dpr;
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, strip.width, strip.height);
    sctx.imageSmoothingEnabled = true;
    let y = (st.stripTop + STRIP_PAD) * dpr;
    st.rows.forEach((row, ri) => {
      const k = st.ks[ri] * dpr, rh = Math.max(...row.map(r => r.h)) * k;
      const total = row.reduce((a, r) => a + r.w * k, 0);
      const free = vw * dpr - 2 * STRIP_PAD * dpr - total;
      let x = STRIP_PAD * dpr + (row.length === 1 ? (row[0].align === 'left' ? 0 : row[0].align === 'right' ? free : free / 2) : 0);
      const gap = row.length > 1 ? free / (row.length - 1) : 0;
      row.forEach(r => {
        sctx.drawImage(st.layer, r.x, r.y, r.w, r.h, Math.round(x), Math.round(y + (rh - r.h * k) / 2), Math.round(r.w * k), Math.round(r.h * k));
        x += r.w * k + gap;
      });
      y += rh + ROW_GAP * dpr;
    });
    st.rows.forEach(row => row.forEach(r => st.lctx.clearRect(r.x, r.y, r.w, r.h)));
    main.drawImage(st.layer, 0, 0);
  }

  // ------------------------------------------------------------------ public
  function init(cfg) {
    st.cfg = cfg;
    if (!root) build();
    if (cfg.font) root.style.fontFamily = cfg.font;
    const t = cfg.theme || {};
    const css = D.documentElement.style;
    css.setProperty('--nbp-a', t.a || '#39ff6a'); css.setProperty('--nbp-b', t.b || t.a || '#ff4bd8');
    css.setProperty('--nbp-a2', t.a2 || 'rgba(255,255,255,.12)');
    st.rows = cfg.hud && cfg.hud.rows ? cfg.hud.rows : null;
    window.addEventListener('resize', layout);
    window.addEventListener('orientationchange', () => setTimeout(layout, 200));
    // the leaderboard / prize overlays sit over a run in progress: keep the pad and strip out of their way
    setInterval(() => {
      const hide = !!(window.NBScores && NBScores.active);
      if (hide !== st.overlay) { st.overlay = hide; root.style.visibility = strip.style.visibility = hide ? 'hidden' : ''; if (hide) release(); }
    }, 200);
    paint(); layout();
  }
  function setHud(rows) { if (rows === st.rows) return; st.rows = rows; layout(); }
  function show(on) {
    if (!root) return;
    on = !!on && isCoarse();
    if (on === st.shown) return;
    st.shown = on; root.classList.toggle('on', on);
    if (!on) release();
    layout();
  }
  window.NBPad = {
    init, set, show, layout, release, lit, setHud, hudLayer, hudFlush,
    get info() { return st.info; },
    get shown() { return st.shown; },
    sw: () => st.info.sw, sh: () => st.info.sh,
  };
})();
/* NB-PAD END */
