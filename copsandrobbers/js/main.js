// COPS AND ROBBERS — Neon Bread Studios. Open world (Dec 26 2026): no story, no ending.
// Boot, main loop, screens (title, creator, home, phone, shops, property, market), saving, jobs, penalties.
import { THREE, R, initRenderer, resize, buildTextures, initFX, updateFX, clearDecals, setDaylight, dayOf, updateLight, tuneGfx, cycleGfx, gfxLabel, animMarker, makeMarker, disposeGroup } from './gfx.js';
import { buildCity, CITY } from './city.js';
import { G, $, fmt$, hpMax, isCoarse, dist2, lsGet, lsSet, pick, irand, rand, dist, angTo } from './state.js';
import { theName, NAMES, GORE_KEY, GAME_ID, WEAPONS, TOOLS, CLOTHES, BUY_CARS, CARS, CAR_COLORS, PRODUCT, ARMOR_PRICE, SKINS, HAIR_COLS, BASE_SHIRTS, EXTRA_SHIRTS, BASE_PANTS, EXTRA_PANTS, HAIR_M, HAIR_F, JOBS, ONLINE, HOMES, BUSINESSES, DRUG_KEYS, BIZ_CAP_HOURS, CRED, xpFor, HOODS, HOOD_NAME, MAP, ARSENAL_MAX, HOT_SELL, HOT_CLEAN, PAWN_HOT, SILENCER_PRICE, BOTTLE_PACK, DRILL_PRICE, BANK_COOLDOWN, JOB_CD, FOOD, SNACKS, SNACK_MAX, VEND_UP, HOSPITAL_PRICE, HALFX, HALFZ } from './config.js';
import { Snd } from './audio.js';
import { In, initInput, pollInput, releaseLock, requestLock, resetTouchSticks, takeMenu } from './input.js';
import { updateWorld, manageSpawns, clearWorld, clearHeat, heatLevel, addCar, addPerson, toast, GANG_LOOK, startCover, endCover, stopAlarms } from './world.js';
import { ownedHomes, gar, capOf, hasRoom, newRec, takeOut, returnCar, returnAllOut, evictGarage, allParked, scrapValue } from './garage.js';
import { makePlayer, buildPlayerModel, updatePlayer, updateCamera, garageSpot, updateBuyers, updateFence, exitCar, enterCar, homePlace } from './play.js';
import { JOB_DEFS, MX, cleanupJob, clearMarks, jobInfo, jobAvail } from './jobs.js';
import { updateOpps, clearOpp, oppActions, oppEnterCar } from './opps.js';
import { buildRooms, updateRoom, roomAI, navTo, roomHit, resetRoom } from './interior.js';
import { propRay, hitProp } from './smash.js';
import { atmUse, atmOpen, atmTick } from './atm.js';
import { mallActions, mallTick, mallCop, enterMall } from './mall.js';
import { buildHomes, enterHomeRoom, clearHomeRoom, updateHome, swimIn } from './home.js';
import { startSales, startSpree, salesLock, spreeLock, updateRoute, skipStop, quitRoute, routeLostRows, dropRoute } from './routes.js';
import { playPool, playGolf } from './minigames.js';
import { newSave, loadSave, writeSave, hasSave, signedIn } from './save.js';
import { addXP, addCred, credBand, rankName, pay, canPay, wealth, stashCap, stashCapFor, tickMarkets, tickRaids, homePrice, homeSellPrice, sellPrice, buyPrice, drugOpen, soldText, bizEarned, bizRate, collectBiz, bizUpCost } from './economy.js';
import { show, hideScreens, menu, refresh, navMenus, curScreen, setLinks, focItem, focOf, say, dialogOn, tickDialog, initDialog, initHud, resizeHud, drawHud, drawBigMap, mapToWorld, worldToMap, clampMap, mapZooms, mapKey } from './ui.js';

G.stats = {};
G.gore = lsGet(GORE_KEY) === 'low' ? 'low' : 'max';

// ---------------------------------------------------------------- boot
function boot() {
  initMapTap();
  initRenderer($('view'));
  buildTextures();
  buildCity();
  buildRooms(); buildHomes();
  G.mallActions = mallActions; G.mallCop = mallCop; G.mallTick = mallTick; G.enterMall = enterMall; G.onArcade = path => tvPlay(path, resume);
  G.navTo = navTo; G.roomAI = roomAI; G.roomHit = roomHit; G.propRay = propRay; G.propHit = hitProp;
  initFX();
  initInput();
  initHud();
  initDialog();
  layout();
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));
  window.addEventListener('nb-sync', () => { if (G.mode === 'title') titleScreen(); });
  if (window.NBScores && window.NBScores.acct) window.NBScores.acct.onChange(() => { if (G.mode === 'title') titleScreen(); });
  MX.say = say; MX.complete = completeJob; MX.fail = failJob;
  G.oppActions = oppActions; G.oppEnterCar = oppEnterCar;
  document.addEventListener('visibilitychange', () => Snd.pauseAll(document.hidden));
  // the pause menu's music/sound fx slider: tap or drag the bar (delegated, since the row repaints)
  { let on = false; const pm = $('pauseMenu');
    const set = e => { const bar = pm.querySelector('.mix'); if (!bar) return; const r = bar.getBoundingClientRect(); Snd.setMix(((e.clientX - r.left) / r.width) * 2 - 1); const p = (Snd.mix + 1) * 50 + '%'; bar.querySelector('.mixFill').style.width = p; bar.querySelector('.mixKnob').style.left = p; };
    pm.addEventListener('pointerdown', e => { if (!e.target.closest('.mix')) return; e.stopPropagation(); on = true; try { pm.setPointerCapture(e.pointerId); } catch (_) { } set(e); });
    pm.addEventListener('pointermove', e => { if (on) set(e); });
    const off = () => { on = false; }; pm.addEventListener('pointerup', off); pm.addEventListener('pointercancel', off); }
  { let dx0 = null; const cr = $('creator');
    cr.addEventListener('pointerdown', e => { if (e.target.closest('.panel')) return; dx0 = e.clientX; try { cr.setPointerCapture(e.pointerId); } catch (_) { } });
    cr.addEventListener('pointermove', e => { if (dx0 == null) return; PV.drag += (e.clientX - dx0) * 0.012; dx0 = e.clientX; });
    const up = () => { dx0 = null; }; cr.addEventListener('pointerup', up); cr.addEventListener('pointercancel', up); }
  G.onWasted = () => over('wasted'); G.onBusted = () => over('busted');
  G.onEnterSafe = enterHome; G.autosave = autosave;
  G.onCrime = onCrime; G.onCredBand = now => { if (now === 'CROSSED OVER') G.pendingCrossed = true; };
  G.onBuyHome = id => buyHome(id, null); G.onBuyBiz = id => buyBiz(id, null); G.onCollect = collectAt; G.onCarLost = c => { const r = c.rec; c.rec = null; const at = returnCar(r); toast('YOUR ' + CARS[r.type].name + (at ? ' WILL BE BACK IN THE ' + HOMES[at].name + ' GARAGE' : ' IS BACK, BUT EVERY GARAGE IS FULL. DECIDE AT ANY HOME'), '#ffd23a'); writeSave(); }; G.onFood = k => foodMenu(k); G.onSnacks = vend => snackShop(0, !!vend); G.onAtm = () => stashMenu(true); G.atmUse = atmUse; G.atmOpen = atmOpen; G.onHospital = hospital; G.onGolf = () => { G.mode = 'paused'; releaseLock(); hideTouch(); gameMenu('golf'); }; G.onFence = pawn => fenceMenu(0, !!pawn);
  R.camera.position.set(0, 60, 120); R.camera.lookAt(0, 0, 0);
  titleScreen();
  $('loading').style.display = 'none'; window.__booted = true;
  requestAnimationFrame(loop);
}
function layout() {
  resize(); resizeHud();
  const vw = window.innerWidth, vh = window.innerHeight, s = Math.min(vw / 1920, vh / 1080);
  $('stage').style.transform = `translate(-50%,-50%) scale(${s})`;
  $('rotate').classList.toggle('on', isCoarse() && vh > vw);
}

// ---------------------------------------------------------------- loop
let last = performance.now(), titleT = 0, slowT = 0, squadT = 120;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
  if (G.mode === 'play') tuneGfx(raw);
  G.dt = dt;
  const playing = G.mode === 'play';
  pollInput(dt, !!(G.player && G.player.car));
  touchUi();
  if (G.mgOn) takeMenu();
  else if (G.tvOn) { takeMenu(); if (In.phoneE) tvOff(); }   // controller: touchpad / Share (Circle belongs to the game)
  else if ((G.mode !== 'play' || dialogOn()) && curScreen() === 'mapScr' && !dialogOn()) mapTick(dt);
  else if (G.mode !== 'play' || dialogOn()) navMenus(); else takeMenu();
  tickDialog(dt);
  if (G.mode === 'title') { titleT += dt * 0.05; R.camera.position.set(Math.sin(titleT) * 105, 42, Math.cos(titleT) * 105); R.camera.lookAt(0, 0, 0); }
  if (G.mode === 'creator' || G.mode === 'safe') previewCam(dt);
  // markets and business clocks run on real time
  slowT -= dt; if (slowT <= 0 && G.save && G.player) { slowT = 1; tickMarkets(); }
  if (playing) {
    if (In.pauseE && !dialogOn()) pause();
    else if (In.phoneE && !dialogOn() && !G.frozen) phone();
    else if (In.mapE && !dialogOn() && !G.frozen) { stopForMenu(); Snd.setSiren(0, 0); mapScreen(resume); }
    else if (G.pin && dist2(G.player.car ? G.player.car.x : G.player.x, G.player.car ? G.player.car.z : G.player.z, G.pin.x, G.pin.z) < 100) { setPin(null); toast('YOU MADE IT', '#ff4adf'); Snd.sfx('cash', 0.5); }
    else if (G.pendingCrossed && !dialogOn() && !G.frozen) crossedOver();
    else if (!G.frozen && !dialogOn()) {
      G.t += dt;
      updatePlayer(dt);
      updateWorld(dt);
      if (G.inside) { if (G.inside.home) updateHome(dt); else updateRoom(dt); }
      manageSpawns(dt);
      updateBuyers(dt); updateFence();
      tickRaids(dt, heatLevel());
      hitSquads(dt);
      if (G.coverT > 0) { G.coverT -= dt; if (G.coverT <= 0) endCover(false); }
      if (!(G.inside && G.inside.home)) tickClock(dt);
      if (G.mission && G.mission.def.update) G.mission.def.update(G.mission, dt);
      if (G.route) updateRoute();
      updateOpps(dt); atmTick();
      if (G.pin) { animMarker(G.pin.m, G.t); const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z; G.pin.m.userData.beam.visible = dist2(px, pz, G.pin.x, G.pin.z) > 25; }
      for (const k of G.markers) { animMarker(k.m, G.t); const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z; k.m.userData.beam.visible = dist2(px, pz, k.x, k.z) > 25; }
    }
    if (G.player) updateCamera(dt);
  }
  if (!playing) { Snd.setEngine(false); Snd.quietLoops(); }
  updateFX(playing && !G.frozen ? dt : 0);
  drawHud(dt);
  updateLight(dt);
  R.renderer.render(R.scene, R.camera);
}
function touchUi() {
  const on = G.dev === 'touch' && G.mode === 'play' && !dialogOn() && G.player && !G.player.dead;
  $('touch').classList.toggle('on', !!on);
  if (on) { const hs = Math.max(0.82, Math.min(innerWidth / 1280, innerHeight / 720) * 1.15); $('tPhone').style.left = Math.round(170 * hs + 12) + 'px';
    const mh = G.hud.mapHit, tm = $('tMap'); if (mh) { tm.style.left = (mh.x - mh.r) + 'px'; tm.style.top = (mh.y - mh.r) + 'px'; tm.style.width = tm.style.height = (2 * mh.r) + 'px'; } }
  if (on) { const car = !!G.player.car; $('touch').classList.toggle('car', car); $('tAction').querySelector('span').textContent = car ? 'EXIT' : 'ACTION'; }
  document.body.classList.toggle('playing', G.mode === 'play');
}
// the creator / wardrobe camera: the character stands big on the left of the menu, the camera zooms to the part
// you're on (each row has a zoom), and you turn them by hand (drag, right stick, Q / E)
const ZOOM = { full: { d: 3.0, y: 0.95 }, head: { d: 1.55, y: 1.7 }, neck: { d: 1.8, y: 1.5 }, torso: { d: 2.0, y: 1.2 }, legs: { d: 2.3, y: 0.6 } };
const PV = { d: 3.0, y: 0.95, yaw: 0, drag: 0 };
function creatorCam(dt) {
  const pl = G.player, P = homePlace(G.save.home), a = atHome() && G.pvA != null ? G.pvA : P.a, nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
  const it = focItem('creatorMenu'), z = ZOOM[(it && it.zoom) || 'full'], k = Math.min(1, dt * 6);
  PV.d += (z.d - PV.d) * k; PV.y += (z.y - PV.y) * k;
  PV.yaw += ((In.padRX || 0) + (In.keys.KeyE ? 1 : 0) - (In.keys.KeyQ ? 1 : 0)) * 2.4 * dt + PV.drag; PV.drag = 0;
  pl.m.root.rotation.y = a + PV.yaw;
  // put the character in the open space left of the menu panel (about x 380 of the 1920 stage)
  const sc = Math.min(innerWidth / 1920, innerHeight / 1080), sx = (innerWidth - 1920 * sc) / 2 + 380 * sc;
  const ndc = sx / innerWidth * 2 - 1, tanH = Math.tan(R.camera.fov * Math.PI / 360) * R.camera.aspect, shift = -ndc * tanH * PV.d;
  const cy = PV.y + 0.12 + 0.08 * PV.d;
  R.camera.position.set(pl.x + nx * PV.d + tx * shift, cy, pl.z + nz * PV.d + tz * shift);
  R.camera.lookAt(pl.x + tx * shift, PV.y + 0.12, pl.z + tz * shift);
}
function previewCam(dt) {
  const pl = G.player; if (!pl) return;
  if (G.mode === 'creator') { creatorCam(dt); return; }
  pl.m.root.rotation.y += dt * 0.6;
  const P = homePlace(G.save.home), a = P.a, nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
  R.camera.position.set(pl.x + nx * 3.8 + tx * 1.3, 1.45, pl.z + nz * 3.8 + tz * 1.3);
  R.camera.lookAt(pl.x + tx * 1.3, 1.0, pl.z + tz * 1.3);
}

// ---------------------------------------------------------------- the clock: 2 real minutes = 1 game hour (a day is 48 minutes)
let lastDay = -1;
function tickClock(dt) {
  const s = G.save; if (!s) return;
  s.clock = ((s.clock == null ? 8 : s.clock) + dt / 120) % 24;
  if (G.inside) return;   // rooms keep their own light
  const [k, w] = dayOf(s.clock), key = Math.round(k * 200) + Math.round(w * 50) * 1000;
  if (key !== lastDay) { lastDay = key; setDaylight(k, w); }
}
export const clockText = () => { const h = G.save ? G.save.clock || 0 : 0, hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10; return ((hh + 11) % 12 + 1) + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' AM' : ' PM'); };
G.clockText = clockText;
// ---------------------------------------------------------------- XP + Street Cred from crimes
const CRIME_REWARD = { mug: [5, 0.3], carjack: [3, 0.1], kill: [2, 0], killCop: [10, 1], store: [30, 2], sale: [2, 0.15], hitCop: [1, 0.1], punch: [1, 0], hitrun: [1, 0], explode: [2, 0] };
function onCrime(type) { const r = CRIME_REWARD[type]; if (!r) return; addXP(r[0]); if (r[1]) addCred(r[1]); }

// ---------------------------------------------------------------- title + new game
function titleScreen() {
  G.mode = 'title'; releaseLock(); if (G.opp) clearOpp(); resetRoom();
  if (window.NBA) NBA.quit();
  Snd.setSiren(0, 0); Snd.setEngine(false); stopAlarms(); dropRoute(); Snd.playTrack('title');
  hideTouch();
  show('title');
  const has = hasSave(), items = [];
  if (has) items.push({ label: 'CONTINUE', action: continueGame });
  items.push({ label: 'NEW GAME', action: () => has ? confirmNew() : pickSide() });
  menu('titleMenu', items);
  // everything else is a small icon on the right (EXIT TO ARCADE is off the title for now)
  sideIcons('title', 'titleMenu', 'titleIcons', titleScreen, null);
  $('titleNote').innerHTML = signedIn() ? 'SIGNED IN. YOUR GAME SAVES TO YOUR ACCOUNT.' : has ? 'PLAYING AS A GUEST: YOUR SAVE LIVES ON THIS DEVICE ONLY.<br>SIGN IN SO YOU DON\'T LOSE IT.' : 'PLAYING AS A GUEST: SIGN IN TO KEEP YOUR SAVE ON ANY DEVICE.';
}
const ICON = (() => {
  const S = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  return {
    account: S('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    fs: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    fsOff: S('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
    sound: S('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
    soundOff: S('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
    gore: S('<path d="M12 3c3.5 5 6 8.2 6 11.5A6 6 0 0 1 6 14.5C6 11.2 8.5 8 12 3z"/>'),
    exit: S('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  };
})();
const soundLabel = () => 'SOUND: ' + (Snd.muted ? 'OFF' : 'ON');
const goreLabel = () => 'GORE: ' + (G.gore === 'low' ? 'LOW' : 'MAX');
// the column of small icon buttons on the right of the title and pause screens: account, full screen, sound, gore
function sideIcons(scr, mainId, iconId, reopen, back) {
  const ic = (svg, cap) => '<span class="ico">' + svg + '</span><em>' + cap + '</em>';
  const icons = [{ label: () => ic(ICON.account, signedIn() ? 'ACCOUNT' : 'SIGN IN'), action: () => window.NBScores && window.NBScores.account({ game: GAME_ID, onClose: () => reopen() }) }];
  if (fsOK) icons.push({ label: () => ic(fsEl() ? ICON.fsOff : ICON.fs, fsEl() ? 'EXIT FULL' : 'FULL SCREEN'), action: toggleFullscreen });
  icons.push({ label: () => ic(Snd.muted ? ICON.soundOff : ICON.sound, Snd.muted ? 'SOUND OFF' : 'SOUND ON'), action: toggleSound });
  icons.push({ label: () => ic(ICON.gore, 'GORE ' + (G.gore === 'low' ? 'LOW' : 'MAX')), cls: 'red', action: toggleGore });
  menu(iconId, icons, back ? { back } : undefined);
  setLinks(scr, { [mainId]: { r: iconId }, [iconId]: { l: mainId } }, mainId);
}
function toggleSound() { Snd.setMuted(!Snd.muted); ['titleMenu', 'titleIcons', 'pauseMenu', 'pauseIcons'].forEach(refresh); }
function toggleGore() { G.gore = G.gore === 'low' ? 'max' : 'low'; lsSet(GORE_KEY, G.gore); ['titleMenu', 'titleIcons', 'pauseMenu', 'pauseIcons'].forEach(refresh); }
// full screen (hidden where the browser doesn't allow it, e.g. iPhone Safari)
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOK = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const fsLabel = () => fsEl() ? 'EXIT FULL SCREEN' : 'FULL SCREEN';
function toggleFullscreen() {
  const d = document, el = d.documentElement;
  try {
    const p = fsEl() ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' });
    if (p && p.catch) p.catch(() => {});
  } catch (e) { }
}
['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => { layout(); ['titleMenu', 'titleIcons', 'pauseMenu', 'pauseIcons'].forEach(refresh); }));
function exitToArcade() { if (window.NBA) NBA.quit(); location.href = location.origin + '/'; }
function confirmNew() {
  show('confirm');
  $('confirmMsg').innerHTML = 'START OVER?<br><br>THIS ERASES YOUR SAVED GAME' + (signedIn() ? ' ON EVERY DEVICE.' : '.');
  menu('confirmMenu', [{ label: 'YES, START OVER', cls: 'red', action: pickSide }, { label: 'NO', action: titleScreen }], { foc: 1, back: titleScreen });
}
function pickSide() {
  show('side');
  menu('sideMenu', [
    { label: 'CRIMINAL', sub: 'STACK MONEY. BUILD AN EMPIRE. DON\'T GET CAUGHT.', cls: 'red', action: () => startNew('criminal') },
    { label: 'COP', sub: 'COMING SOON', dis: true },
    { label: 'BACK', cls: 'alt', action: titleScreen },
  ], { back: titleScreen });
}
function startNew(track) { G.save = newSave(track); G.stats = {}; setupWorld(); creator(false); }
function setupWorld() {
  resetRoom(); clearWorld(); clearDecals(); clearMarks(); setPin(null);
  if (G.save.clock == null) G.save.clock = 8;   // a new game starts at 8 AM
  lastDay = -1; tickClock(0);
  dropRoute(); G.mission = null; G.heat = 0; G.t = 0; G.heatFloor = 0; G.pendingCrossed = false;
  const P = homePlace(G.save.home);
  if (G.player) { R.scene.remove(G.player.m.root); disposeGroup(G.player.m.root); }
  makePlayer(P.x, P.z, P.a);
  G.camYaw = P.a + Math.PI; G.camPitch = 0.25;
  tickMarkets();
}
function continueGame() {
  G.save = loadSave(); G.stats = G.save.stats || {};
  returnAllOut();   // cars left out on the street last time are back in their garages
  setupWorld();
  let pos = G.save.pos;
  if (G.save.city !== MAP.id) { pos = G.save.pos = null; G.save.city = MAP.id; }   // saved on an older map: that spot could be inside a building now, so start at home
  if (pos && (Math.abs(pos.x) > HALFX + 80 || Math.abs(pos.z) > HALFZ + 80)) pos = G.save.pos = null;
  if (pos) { const pl = G.player; pl.x = pos.x; pl.z = pos.z; pl.a = pos.a || 0; G.camYaw = pl.a; startPlay(); toast('WELCOME BACK', '#ffffff'); }
  else homeMenu();
}

// ---------------------------------------------------------------- character creator + wardrobe
function creator(wardrobe) {
  G.mode = 'creator'; releaseLock();
  show('creator');
  const c = G.save.char, pl = G.player, owned = id => !!G.save.clothes[id];
  pl.m.root.position.set(pl.x, 0.12, pl.z); pl.m.gun.visible = false;
  const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
  const shirts = () => owned('colors') ? BASE_SHIRTS.concat(EXTRA_SHIRTS) : BASE_SHIRTS;
  const pants = () => owned('colors') ? BASE_PANTS.concat(EXTRA_PANTS) : BASE_PANTS;
  const swatch = col => '<i class="sw" style="background:' + col + '"></i>';
  const rebuild = () => { buildPlayerModel(); pl.m.root.position.set(pl.x, 0.12, pl.z); pl.m.gun.visible = false; };
  const row = (name, get, set, zoom) => ({ zoom, label: () => name + ': ' + get(), left: () => { set(-1); rebuild(); }, right: () => { set(1); rebuild(); } });
  PV.yaw = 0; PV.drag = 0;
  const items = [
    row('BODY', () => c.gender === 'f' ? 'FEMALE' : 'MALE', () => { c.gender = c.gender === 'f' ? 'm' : 'f'; c.hair = (c.gender === 'f' ? HAIR_F : HAIR_M)[0]; }),
    row('SKIN', () => swatch(c.skin), d => { c.skin = cyc(SKINS, c.skin, d); }),
    row('HAIR', () => c.hair.toUpperCase(), d => { c.hair = cyc(c.gender === 'f' ? HAIR_F : HAIR_M, c.hair, d); }, 'head'),
    row('HAIR COLOR', () => swatch(c.hairCol), d => { c.hairCol = cyc(HAIR_COLS, c.hairCol, d); }, 'head'),
    row('SHIRT', () => swatch(c.shirt), d => { c.shirt = cyc(shirts(), c.shirt, d); }, 'torso'),
    row('PANTS', () => swatch(c.pants), d => { c.pants = cyc(pants(), c.pants, d); }, 'legs'),
  ];
  if (wardrobe) {
    const slot = (name, key, opts, zoom) => { const list = [null].concat(opts.filter(owned)); if (list.length > 1) items.push(row(name, () => c[key] ? CLOTHES.find(x => x.id === c[key]).name : 'NONE', d => { c[key] = cyc(list, c[key] || null, d); }, zoom)); };
    slot('TOP', 'top', ['hoodie', 'track', 'leather'], 'torso'); slot('HAT', 'hat', ['cap', 'beanie'], 'head'); slot('FACE', 'face', ['shades'], 'head'); slot('NECK', 'neck', ['chain'], 'neck');
    items.push({ label: 'BUY CLOTHES', cls: 'alt', action: buyClothes });
    items.push({ label: 'DONE', action: () => { writeSave(); homeMenu(); } });
    $('creatorTitle').textContent = 'WARDROBE';
    $('creatorNote').textContent = 'MONEY: ' + fmt$(wealth()) + ' (CASH + STASH)';
  } else {
    items.push({ label: 'HIT THE STREETS', action: () => { writeSave(); firstStart(); } });
    $('creatorTitle').textContent = 'WHO ARE YOU?';
    $('creatorNote').textContent = 'MORE CLOTHES UNLOCK WITH CASH AS YOU GO.';
  }
  menu('creatorMenu', items, { back: wardrobe ? () => { writeSave(); homeMenu(); } : titleScreen });
}
function buyClothes() {
  list('CLOTHES', CLOTHES.map(it => ({
    label: it.name + (G.save.clothes[it.id] ? ' (OWNED)' : '  ' + fmt$(it.price)), dis: !!G.save.clothes[it.id],
    action: () => buy(it.price, () => { G.save.clothes[it.id] = true; const k = { top: 'top', hat: 'hat', face: 'face', neck: 'neck' }[it.slot]; if (k) G.save.char[k] = it.id; buildPlayerModel(); }, buyClothes),
  })), () => creator(true));
}
function firstStart() {
  G.mode = 'safe'; hideScreens();
  say([
    ['narrator', NAMES.city + '. ' + NAMES.flats + '.'],
    ['narrator', 'A crash pad, ' + fmt$(G.save.cash) + ' and nothing to lose. Time to get paid.'],
    ['fixer', 'Phone\'s got work on it. Do jobs, stack money, buy the city. And don\'t be a rat.'],
  ], () => enterHome(G.save.home));
}

// ---------------------------------------------------------------- generic list screen
let listBack = null;
function list(title, items, back, info, note, foc, noBack, one) {   // one = single column, narrow panel
  // the same menu re-opening (after a purchase, a deposit...) keeps the cursor on what you picked
  if (foc == null && curScreen() === 'list' && $('listTitle').textContent === title) foc = Math.min(focOf('listMenu'), items.length + (noBack ? -1 : 0));
  show('list'); $('listTitle').textContent = title;
  $('listTabs').style.display = 'none'; $('listTabs').innerHTML = ''; setLinks('list', null); G.listTab = null;
  listBack = back;
  if (!noBack) items.push({ label: 'BACK', cls: 'alt', action: back });
  $('list').classList.toggle('one', !!one);
  menu('listMenu', items, { back, foc: foc || 0, one: !!one });
  $('listInfo').innerHTML = info != null ? info : 'CASH <b>' + fmt$(G.save.cash) + '</b> &nbsp; STASH <b>' + fmt$(G.save.stash) + '</b>';
  $('listNote').innerHTML = note || '';
}
function listNote(m) { $(curScreen() === 'market' ? 'mkNote' : 'listNote').textContent = m; }
// pay from cash on hand, then the stash
function buy(price, fn, again) {
  if (!pay(price)) { Snd.sfx('deny'); listNote('NOT ENOUGH MONEY (CASH + STASH)'); return false; }
  fn(); Snd.sfx('cash'); writeSave(); if (again) again(); return true;
}

// ---------------------------------------------------------------- home
function enterHome(id) {
  if (G.mission) { toast('FINISH THE JOB FIRST (OR QUIT IT FROM PAUSE)', '#ffd23a'); return; }
  G.at = id || G.save.home; G.save.home = G.at;   // a street opportunity carries on (going home clears the heat it needs you to lose)   // you come back out (and start next time) where you went in
  G.homeNote = heatLevel() >= 1 ? 'YOU MADE IT HOME. HEAT\'S OFF.' : '';
  Snd.sfx('door');
  G.save.armor = Math.round(G.player.armor);   // home doesn't heal: food, snacks and the hospital do
  if (G.player.car) exitCar(true);
  clearHeat(); writeSave();
  const go = () => {
    G.mode = 'play'; hideScreens(); hideTouch();
    enterHomeRoom(G.at, () => { if (G.homeNote) { toast(G.homeNote, '#7dff8a'); G.homeNote = ''; } });
    Snd.unlock(); Snd.startMusic(); if (G.dev === 'key') requestLock(); resetTouchSticks();
  };
  if ((G.save.lost || []).length) lostCars(go); else go();
}
// inside a home there's no menu: every "back" from a home screen (stash, closet, laptop...) drops you back in the room
const atHome = () => !!(G.inside && G.inside.home);
// a lost car with no garage space anywhere: scrap it, or scrap a parked one instead and keep this one
function lostCars(then) {
  const s = G.save, rec = (s.lost || [])[0];
  if (!rec) { then(); return; }
  G.mode = 'safe'; releaseLock(); hideTouch();
  const C = CARS[rec.type], items = [{ label: 'SCRAP IT TO ' + NAMES.chop + '  +' + fmt$(scrapValue(rec)), cls: 'red', action: () => { s.lost.shift(); s.cash += scrapValue(rec); Snd.sfx('cash'); writeSave(); lostCars(then); } }];
  for (const p of allParked()) items.push({ label: 'SCRAP YOUR ' + CARS[p.r.type].name + ' AT THE ' + HOMES[p.id].name + ' INSTEAD  +' + fmt$(scrapValue(p.r)), sub: (p.r.owned ? 'BOUGHT' : 'STOLEN') + '. YOUR ' + C.name + ' TAKES ITS SPOT', action: () => {
    gar(p.id).splice(p.i, 1, rec); s.lost.shift(); s.cash += scrapValue(p.r); Snd.sfx('cash'); writeSave(); lostCars(then);
  } });
  list('NO ROOM FOR YOUR ' + C.name, items, null, 'YOUR ' + (rec.owned ? 'BOUGHT' : 'STOLEN') + ' ' + C.name + ' CAME BACK, BUT EVERY GARAGE IS FULL.', NAMES.chop + ' PAYS HALF ' + (rec.owned ? 'WHAT IT COST NEW' : 'ITS STREET VALUE') + '.', 0, true);
}
function homeMenu() {
  if (atHome()) { resume(); return; }
  enterHome(G.at || G.save.home);
}
function leaveHome(drive) {
  clearHomeRoom();
  const P = homePlace(G.at && G.save.homes[G.at] != null ? G.at : G.save.home), pl = G.player;
  pl.x = P.x + Math.sin(P.a) * 1.2; pl.z = P.z + Math.cos(P.a) * 1.2; pl.a = P.a;
  G.camYaw = P.a; G.camPitch = 0.25;
  if (G.pendingCar) {
    const gs = garageSpot(G.at || G.save.home), pc = G.pendingCar; G.pendingCar = null;
    for (const c of G.cars) if (dist2(c.x, c.z, gs.x, gs.z) < 16) c.x += 6;
    const car = addCar(pc.type, gs.x, gs.z, gs.a, { ai: 'parked', color: pc.color, owned: pc.owned, noDespawn: true });
    car.rec = pc;   // if it's lost, it finds its way back to a garage
    if (drive) { startPlay(); enterCar(car); Snd.sfx('door'); return; }
  }
  Snd.sfx('door');
  startPlay();
}
// ---- the TV: Neon Bread games, full screen "on the TV". Their scores count like they do in the arcade.
const TV_GAMES = [['YEET THE BABY', '/yeet/', 'THERE\'S MORE THAN ONE WAY TO GET A BABY TO STOP CRYING. LONGEST YEET WINS!'], ['BODY THE KAREN', '/karen/', 'SHE WANTS TO GET YOU FIRED. LAY HER ASS OUT!']];
function tvMenu() {
  list('TV', TV_GAMES.map(([name, path, line]) => ({ label: 'PLAY ' + name, sub: line, action: () => tvPlay(path) })), homeMenu,
    'KICK BACK ON THE COUCH', 'TO GET OFF THE TV: THE X IN THE CORNER, ESC, OR THE TOUCHPAD / SHARE BUTTON ON A CONTROLLER.', 0, false, true);
}
function tvPlay(path) {
  hideScreens(); G.tvOn = true; G.mode = 'paused';
  Snd.playTrack(null);
  const box = document.createElement('div'); box.id = 'tvBox';
  box.innerHTML = '<div class="tvBezel"><iframe allow="autoplay; fullscreen; gamepad" src="' + path + '"></iframe></div><button class="tvX" aria-label="Off the TV">&times;</button>';
  document.body.appendChild(box);
  const fr = box.querySelector('iframe');
  box.querySelector('.tvX').addEventListener('click', tvOff);
  // the game's own "exit to arcade" leaves its page: that just turns the TV off
  fr.addEventListener('load', () => { try { if (!fr.contentWindow.location.pathname.startsWith(path)) tvOff(); } catch (e) { tvOff(); } });
  setTimeout(() => { try { fr.focus(); } catch (e) { } }, 300);
}
window.addEventListener('keydown', e => { if (G.tvOn && e.code === 'Escape') tvOff(); });
function tvOff() {
  if (!G.tvOn) return;
  G.tvOn = false; const b = $('tvBox'); if (b) b.remove();
  Snd.startMusic(); resume();
}
// ---- pool (8-ball) at home and golf (9 holes) at the golf club, both against the computer, with a bet
const MG = { level: 'medium', bet: 0 }, LEVELS = ['easy', 'medium', 'hard'], BETS = [0, 100, 500, 1000];
function gameMenu(kind) {
  const golf = kind === 'golf', s = G.save, fee = golf && !s.biz.golf ? 200 : 0, back = golf ? resume : homeMenu;
  const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
  list(golf ? 'GOLF: 9 HOLES' : 'POOL: 8-BALL', [
    { label: () => 'COMPUTER: ' + MG.level.toUpperCase(), left: () => { MG.level = cyc(LEVELS, MG.level, -1); }, right: () => { MG.level = cyc(LEVELS, MG.level, 1); } },
    { label: () => 'BET: ' + (MG.bet ? fmt$(MG.bet) : 'NONE'), left: () => { MG.bet = cyc(BETS, MG.bet, -1); }, right: () => { MG.bet = cyc(BETS, MG.bet, 1); } },
    { label: golf ? 'TEE OFF' + (fee ? '  ' + fmt$(fee) : '') : 'RACK \'EM', sub: (fee ? 'GREEN FEE ' + fmt$(fee) + (MG.bet ? ' + ' : '') : '') + (MG.bet ? 'YOUR ' + fmt$(MG.bet) + ' BET. WIN AND YOU GET ' + fmt$(MG.bet * 2) : fee ? '' : 'JUST FOR FUN'), cls: 'red', action: () => startMini(kind, fee) },
  ], back, golf ? (s.biz.golf ? 'IT\'S YOUR CLUB: YOU PLAY FREE' : 'GREEN FEE ' + fmt$(200)) + (s.golfBest ? ' &nbsp; YOUR BEST <b>' + s.golfBest + '</b> (PAR 36)' : '') : 'WINS <b>' + (s.poolWins || 0) + '</b> &nbsp; LOSSES <b>' + (s.poolLosses || 0) + '</b>',
  golf ? 'NINE HOLES AGAINST A COMPUTER GOLFER. LOWEST SCORE WINS. A TIE GIVES YOUR BET BACK.' : 'EIGHT-BALL AGAINST THE COMPUTER. SINK YOUR SEVEN, THEN THE 8.', 0, false, true);
}
function startMini(kind, fee) {
  const s = G.save, cost = fee + MG.bet;
  if (cost && !pay(cost)) { Snd.sfx('deny'); listNote('NOT ENOUGH MONEY (CASH + STASH)'); return; }
  writeSave(); hideScreens(); G.mgOn = true; G.mode = 'paused'; releaseLock(); hideTouch();
  const bet = MG.bet, after = r => {
    G.mgOn = false;
    if (r.win) { s.cash += bet * 2; if (bet) Snd.sfx('cash'); }
    else if (r.tie) s.cash += bet;
    if (kind === 'pool' && !r.quit) { if (r.win) s.poolWins = (s.poolWins || 0) + 1; else s.poolLosses = (s.poolLosses || 0) + 1; }
    if (kind === 'golf' && r.score && (!s.golfBest || r.score < s.golfBest)) s.golfBest = r.score;
    writeSave();
    toast(r.quit ? 'YOU WALKED AWAY' + (bet ? '. THE BET\'S GONE' : '') : r.win ? 'YOU WON' + (bet ? ' +' + fmt$(bet * 2) : '') : r.tie ? 'A TIE. BET RETURNED' : 'YOU LOST' + (bet ? ' -' + fmt$(bet) : ''), r.win ? '#7dff8a' : '#ffd23a');
    resume();
  };
  if (kind === 'pool') playPool({ level: MG.level, bet }, after); else playGolf({ level: MG.level, bet }, after);
}
// ---- the gym: once a real day, +2 max health (up to +20)
function workOut(o) {
  const s = G.save, today = new Date().toDateString();
  if ((s.fit || 0) >= 20) { toast('YOU\'RE IN PEAK SHAPE (MAX HEALTH ' + hpMax() + ')', '#7dff8a'); return; }
  if (s.gymDay === today) { toast('YOU ALREADY WORKED OUT TODAY. COME BACK TOMORROW', '#ffd23a'); return; }
  G.player.hold = { label: 'WORKING OUT', t: 0, dur: 6, x: o.x, z: o.z, r: 2.4, onFoot: true, done: () => { s.fit = Math.min(20, (s.fit || 0) + 2); s.gymDay = today; G.player.hp = Math.min(hpMax(), G.player.hp + 2); writeSave(); Snd.sfx('cash', 0.6); toast('+2 MAX HEALTH (NOW ' + hpMax() + ')', '#7dff8a'); }, fail: () => toast('YOU QUIT ON YOURSELF', '#ff6a6a') };
}
// ---- the trophy wall
function trophyList() {
  const s = G.save, jobs = s.jobs || {}, total = Object.values(jobs).reduce((a, b) => a + b, 0);
  const top = Object.entries(jobs).sort((a, b) => b[1] - a[1])[0];
  const rows = [
    ['JOBS DONE', total], ['FAVORITE JOB', top ? jobInfo(top[0]).name + ' (' + top[1] + 'x)' : '-'], ['BANK JOBS', jobs.bank || 0],
    ['MONEY (CASH + STASH)', fmt$(s.cash + s.stash)], ['HOMES', ownedHomes().length + ' / ' + Object.keys(HOMES).length], ['BUSINESSES', Object.keys(s.biz || {}).length + ' / ' + Object.keys(BUSINESSES).length],
    ['CARS IN YOUR GARAGES', ownedHomes().reduce((n, id) => n + gar(id).length, 0)], ['PAINTINGS STOLEN', s.paintings || 0], ['POOL: WON / LOST', (s.poolWins || 0) + ' / ' + (s.poolLosses || 0)], ['MAX HEALTH', hpMax()],
    ['DRUGS SOLD (LIFETIME)', soldText() || '-'],
  ];
  list('TROPHIES', rows.map(([a, b]) => ({ label: a, sub: String(b), info: true })), homeMenu, 'LV <b>' + s.level + ' ' + rankName() + '</b>', 'PLAQUES GO UP AT 1, 10, 25, 50 AND 100 JOBS, AND AT $10K, $100K, $1M AND $10M. STOLEN PAINTINGS HANG HERE TOO.', 0, false, true);
}
// the things you walk up to at home (screens pause the game like the phone does)
const menuOpen = f => (...a) => { G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks(); Snd.setEngine(false); f(...a); };
G.homeAct = {
  leave: () => leaveHome(),
  stash: menuOpen(() => stashMenu()),
  closet: o => { const pl = G.player; if (o.face != null) pl.a = o.face; G.pvA = pl.a; releaseLock(); hideTouch(); resetTouchSticks(); creator(true); },
  laptop: menuOpen(() => laptop(0)),
  board: menuOpen(() => jobsMenu(homeMenu, 0)),
  shop: menuOpen(() => supplier(0)),
  property: menuOpen(() => property(homeMenu)),
  bed: () => { writeSave(); Snd.sfx('select'); toast('GAME SAVED' + (signedIn() ? '' : ' (THIS DEVICE ONLY. SIGN IN TO KEEP IT)'), '#7dff8a'); },
  garage: menuOpen(() => garage()),
  tv: menuOpen(() => tvMenu()),
  pool: menuOpen(() => gameMenu('pool')),
  swim: () => swimIn(),
  gym: o => workOut(o),
  trophy: menuOpen(() => trophyList()),
  car: i => { if (G.pendingCar) { returnCar(G.pendingCar); G.pendingCar = null; } G.pendingCar = takeOut(G.at || G.save.home, i); writeSave(); leaveHome(true); },
};
function startPlay() {
  G.mode = 'play'; hideScreens(); G.frozen = false;
  Snd.unlock(); Snd.startMusic();
  if (window.NBA && !NBA.active()) NBA.start(GAME_ID, 'solo');
  if (G.dev === 'key') requestLock();
  resetTouchSticks();
}
function stashMenu(atm) {   // at home, or at an ATM
  if (atm) stopForMenu();
  const s = G.save, cap = stashCap(), room = () => cap - s.stash;
  const dep = n => { const a = Math.min(n, s.cash, room()); if (a <= 0) { Snd.sfx('deny'); listNote(room() <= 0 ? 'YOUR STASH IS FULL. A BIGGER HOME HOLDS MORE.' : 'NO CASH ON YOU'); return; } s.cash -= a; s.stash += a; Snd.sfx('cash'); writeSave(); stashMenu(atm); };
  const wd = n => { const a = Math.min(n, s.stash); if (a <= 0) { Snd.sfx('deny'); return; } s.stash -= a; s.cash += a; Snd.sfx('cash'); writeSave(); stashMenu(atm); };
  list(atm ? 'ATM' : 'STASH', [
    { label: 'DEPOSIT ALL', action: () => dep(Infinity) },
    { label: 'WITHDRAW ALL', cls: 'alt', action: () => wd(Infinity) },
    { label: 'DEPOSIT $1,000', action: () => dep(1000) },
    { label: 'WITHDRAW $1,000', cls: 'alt', action: () => wd(1000) },
  ], atm ? resume : homeMenu, 'ON YOU <b>' + fmt$(s.cash) + '</b> &nbsp; STASH <b>' + fmt$(s.stash) + '</b> / ' + (cap === Infinity ? 'NO LIMIT' : fmt$(cap)),
  'ONLY YOU CAN TOUCH YOUR STASH. CASH ON YOU IS 10% GONE IF YOU GET WASTED OR BUSTED. THE LIMIT IS TWICE WHAT THE NEXT HOME UP COSTS, SO IT MOVES WITH THE MARKET. IF IT DROPS BELOW WHAT YOU HAVE, NOTHING IS LOST: YOU JUST CAN\'T PUT MORE IN.');
}
// the SHOP: one screen with a DRUGS / GUNS + AMMO toggle at the top
// a toggle row at the top of a list screen: tabs = [[id, label, open]], call right after list()
function listTabs(tabs, active, back) {
  const T = $('listTabs'); T.style.display = ''; G.listTab = active;
  menu('listTabs', tabs.map(([id, label, open]) => ({ label, cls: id === active ? 'on' : 'alt', action: () => { if (id !== active) { G.keepTabs = true; open(); } } })), { back, foc: Math.max(0, tabs.findIndex(t => t[0] === active)) });
  setLinks('list', { listTabs: { d: 'listMenu' }, listMenu: { u: 'listTabs' } }, G.keepTabs ? 'listTabs' : 'listMenu'); G.keepTabs = false;   // switching tabs keeps you on the tabs
}
const shopTabs = tab => listTabs([['drugs', 'DRUGS', () => supplier(0)], ['guns', 'GUNS + AMMO', () => gunShop(0)]], tab, homeMenu);
// JOBS at home: street jobs + the laptop's online jobs (from the phone it's street jobs only)
const jobTabs = tab => listTabs([['street', 'STREET JOBS', () => jobsMenu(homeMenu, 0)], ['online', 'ONLINE JOBS', () => laptop(0)]], tab, homeMenu);
function supplier(foc) {
  const s = G.save, items = [];
  if (s.cred < 25) { list('SHOP', [], homeMenu, null, '"I DON\'T SELL TO RATS." BUILD YOUR STREET CRED BACK UP.', foc); shopTabs('drugs'); return; }
  // two drugs side by side (weed | pills, then coke | meth), 1 / 5 / 20 units each
  const U = (k, n) => n + ' ' + (n === 1 ? PRODUCT[k].unit : PRODUCT[k].units);
  for (const pair of [['weed', 'pills'], ['coke', 'meth']]) for (const n of [1, 5, 20]) for (const k of pair) {
    const p = buyPrice(k) * n, open = drugOpen(k);
    items.push({ label: 'BUY ' + U(k, n) + (k === 'pills' ? '' : ' OF ' + PRODUCT[k].name) + '  ' + fmt$(p), dis: !open,
      sub: !open ? 'THE SUPPLIER STARTS SELLING ' + PRODUCT[k].name + ' AT LEVEL ' + PRODUCT[k].lvl : 'YOU HAVE ' + U(k, s.product[k]) + '. CORNERS PAY ' + HOODS.map(h => HOOD_SHORT[h] + ' ' + fmt$(sellPrice(k, h))).join(' / '),
      action: () => buy(p, () => { s.product[k] += n; }, () => supplier()) });
  }
  list('SHOP', items, homeMenu, null, credBand().name === 'SOLID' ? 'SOLID CRED: 10% OFF.' : credBand().name === 'SKETCHY' ? 'SKETCHY CRED: THEY CHARGE YOU 20% MORE.' : 'BUYERS HANG OUT ON CORNERS IN DAYLIGHT. PRICES MOVE: CHECK THE MARKET.', foc);
  shopTabs('drugs');
}
function gunShop(foc) {
  const s = G.save, L = s.level, need = { smg: 6, shotgun: 10 }, guns = [], gear = [];
  for (const k of ['pistol', 'smg', 'shotgun']) {
    const W = WEAPONS[k], w = s.weapons[k], lock = L < (need[k] || 1), items = guns;
    if (!w.own) items.push({ label: 'BUY ' + W.name + '  ' + fmt$(W.price), sub: lock ? 'UNLOCKS AT LEVEL ' + need[k] : W.ammoPack + ' ROUNDS INCLUDED', dis: lock, action: () => buy(W.price, () => { w.own = true; w.ammo += W.ammoPack; }, () => gunShop()) });
    else {
      items.push({ label: W.name + ' AMMO +' + W.ammoPack + '  ' + fmt$(W.ammoPrice), sub: 'YOU HAVE ' + w.ammo, action: () => buy(W.ammoPrice, () => { w.ammo += W.ammoPack; }, () => gunShop()) });
    }
  }
  // things to swing
  for (const k of TOOLS) { const W = WEAPONS[k], w = s.weapons[k]; guns.push(w.own ? { label: W.name, sub: 'YOU OWN IT. ' + W.sub, dis: true } : { label: W.name + '  ' + fmt$(W.price), sub: W.sub, action: () => buy(W.price, () => { w.own = true; }, () => gunShop()) }); }
  let items = gear;
  items.push(s.silencer ? { label: 'SILENCER: ' + (s.silOff ? 'OFF' : 'ON'), sub: (s.silOff ? 'OFF: PISTOL + SMG ARE LOUD AND DRAW HEAT LIKE NORMAL' : 'ON YOUR PISTOL AND SMG. SHOTS ARE ONLY NOTICED UP CLOSE') + '. TAP TO TURN IT ' + (s.silOff ? 'ON' : 'OFF') + ' (ALSO IN YOUR PHONE)', action: () => { toggleSilencer(); gunShop(); } }
    : { label: 'SILENCER  ' + fmt$(SILENCER_PRICE), sub: 'FITS THE PISTOL AND SMG. QUIET SHOTS; KILLS NOBODY SEES ADD NO STARS', action: () => buy(SILENCER_PRICE, () => { s.silencer = true; }, () => gunShop()) });
  items.push({ label: 'BOTTLES x' + BOTTLE_PACK.n + '  ' + fmt$(BOTTLE_PACK.price), sub: 'YOU HAVE ' + (s.bottles || 0) + '. THROW ONE (SWITCH TO BOTTLES, SHOOT) TO LURE GUARDS AWAY FOR A FEW SECONDS', action: () => buy(BOTTLE_PACK.price, () => { s.bottles = (s.bottles || 0) + BOTTLE_PACK.n; }, () => gunShop()) });
  items.push({ label: 'BODY ARMOR  ' + fmt$(ARMOR_PRICE), sub: 'ARMOR ' + Math.round(G.player.armor) + '/100', dis: G.player.armor >= 100, action: () => buy(ARMOR_PRICE, () => { G.player.armor = 100; s.armor = 100; }, () => gunShop()) });
  // guns (or their ammo) in the left column, gear in the right
  items = []; for (let r = 0; r < Math.max(guns.length, gear.length); r++) { if (guns[r]) items.push(guns[r]); if (gear[r]) items.push(gear[r]); }
  list('SHOP', items, homeMenu, null, 'TO SELL A GUN (YOURS OR HOT ONES), TAKE IT TO THE FENCE IN THE ALLEY BEHIND ' + NAMES.bar + ' (THE GREEN G ON THE MAP).', foc);
  shopTabs('guns');
}
// the fence in the alley behind the bar buys guns for half what they cost
// pawn: your own pawn shop buys too, but pays less for hot guns and can't clean them
function fenceMenu(foc = 0, pawn = false) {
  G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks(); Snd.setEngine(false);
  const s = G.save, items = [], ars = s.arsenal = s.arsenal || [];
  // hot guns from the arsenal
  const kinds = {}; ars.forEach(g => { kinds[g.type] = (kinds[g.type] || 0) + 1; });
  for (const k of ['pistol', 'smg', 'shotgun']) {
    if (!kinds[k]) continue;
    const W = WEAPONS[k], hot = Math.round(W.price * (pawn ? PAWN_HOT : HOT_SELL));
    items.push({ label: 'SELL A HOT ' + W.name + '  +' + fmt$(hot), sub: 'YOU HAVE ' + kinds[k] + ' IN YOUR ARSENAL', cls: 'red', action: () => { ars.splice(ars.findIndex(g => g.type === k), 1); s.cash += hot; Snd.sfx('cash'); writeSave(); fenceMenu(items.length ? foc : 0, pawn); } });
    if (!pawn) {
      const clean = Math.round(W.price * HOT_CLEAN), have = s.weapons[k] && s.weapons[k].own;
      items.push({ label: 'CLEAN A HOT ' + W.name + ' AND KEEP IT  ' + fmt$(clean), sub: have ? 'YOU ALREADY OWN A ' + W.name : 'HE FILES OFF THE SERIAL NUMBER. IT\'S YOURS, WITH ' + W.ammoPack + ' ROUNDS', dis: have, action: () => {
        if (!pay(clean)) { Snd.sfx('deny'); listNote('NOT ENOUGH MONEY (CASH + STASH)'); return; }
        ars.splice(ars.findIndex(g => g.type === k), 1); s.weapons[k].own = true; s.weapons[k].ammo += W.ammoPack; Snd.sfx('cash'); writeSave(); fenceMenu(0, pawn);
      } });
    }
  }
  for (const k of ['pistol', 'smg', 'shotgun']) {
    const W = WEAPONS[k], w = s.weapons[k]; if (!w || !w.own) continue;
    const price = Math.round(W.price / 2), i = items.length;
    items.push({ label: 'SELL YOUR ' + W.name + '  +' + fmt$(price), sub: w.ammo + ' ROUNDS GO WITH IT', cls: 'red', action: () => {
      w.own = false; w.ammo = 0; s.cash += price; Snd.sfx('cash');
      if (G.player.weapon === k) G.player.weapon = 'fists';
      writeSave(); fenceMenu(i);
    } });
  }
  if (!items.length) items.push({ label: 'YOU\'VE GOT NOTHING ' + (pawn ? 'TO SELL' : 'HE WANTS'), dis: true });
  list(pawn ? 'YOUR PAWN SHOP' : 'THE FENCE', items, resume, 'ARSENAL <b>' + ars.length + '/' + ARSENAL_MAX + '</b> HOT GUNS &nbsp; CASH <b>' + fmt$(s.cash) + '</b>',
    pawn ? 'YOUR OWN GUNS: HALF WHAT YOU PAID. HOT GUNS: ' + Math.round(PAWN_HOT * 100) + '%. THE FENCE PAYS MORE FOR HOT ONES AND CAN CLEAN THEM.' : '"HALF WHAT YOU PAID FOR YOURS. A QUARTER FOR HOT ONES. NO QUESTIONS." BUY GUNS AT HOME.', foc);
}
function garage() {
  const at = G.at || G.save.home, cap = capOf(at), items = [], g = gar(at);
  if (G.pendingCar) { const pc = G.pendingCar; items.push({ label: 'PUT THE ' + CARS[pc.type].name + ' BACK', sub: 'IT\'S WAITING OUT FRONT', action: () => { G.pendingCar = null; returnCar(pc); writeSave(); garage(); } }); }
  g.forEach((r, i) => items.push({ label: 'TAKE THE ' + CARS[r.type].name, sub: (r.owned ? 'BOUGHT' : 'STOLEN') + (G.pendingCar ? '. ONE CAR OUT AT A TIME' : ''), dis: !!G.pendingCar, action: () => { G.pendingCar = takeOut(at, i); writeSave(); listNote('IT\'S OUT FRONT'); garage(); } }));
  if (!g.length) items.push({ label: 'EMPTY. DRIVE A CAR TO THE CURB OUT FRONT TO STORE IT', dis: true });
  for (const t of BUY_CARS) items.push({ label: 'BUY ' + CARS[t].name + '  ' + fmt$(CARS[t].price), cls: 'alt', action: () => {
    if (!hasRoom(at)) { listNote('THIS GARAGE IS FULL. YOUR OTHER HOMES HAVE THEIR OWN.'); Snd.sfx('deny'); return; }
    buy(CARS[t].price, () => g.push(newRec(t, pick(CAR_COLORS), true)), garage);
  } });
  const others = ownedHomes().filter(id => id !== at).map(id => HOMES[id].name.split(' ').pop() + ' ' + gar(id).length + '/' + capOf(id)).join(', ');
  list(HOMES[at].name + ' GARAGE (' + g.length + '/' + cap + ')', items, homeMenu, others ? 'YOUR OTHER GARAGES: ' + others : null);
}

// ---------------------------------------------------------------- street jobs
// ---------------------------------------------------------------- the job board: every job your level has unlocked.
// Jobs cooling off (and crew jobs you don't have the Street Cred for) stay on the list, greyed out with a live countdown.
const jobWait = j => j.id === 'bank' ? Math.max(0, BANK_COOLDOWN - (Date.now() - (G.save.bankT || 0))) : Math.max(0, ((G.save.jobCd || {})[j.id] || 0) - Date.now());
const jobOpen = j => G.save.level >= j.lvl && G.save.cred >= j.cred && jobAvail(j.id);   // racket / insurance need a business you don't own
const mmss = ms => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const TIER_NAME = { s: 'SMALL JOB', m: 'MID JOB', b: 'BIG JOB' }, TIER_ORDER = { s: 0, m: 1, b: 2 };
// why a job can't be started right now ('' = it can)
function jobLock(j) {
  const s = G.save, wait = jobWait(j);
  if (s.cred < j.cred) return 'CREW JOB: NEEDS ' + j.cred + ' STREET CRED (YOU HAVE ' + Math.round(s.cred) + ')';
  if (!jobAvail(j.id)) return 'NO BUSINESS LEFT TO HIT';
  if (j.id === 'bank' && !s.drill) return 'YOU NEED THE DRILL';
  if (wait) return 'COOLING OFF · READY IN ' + mmss(wait);
  return '';
}
let jobsTick = null, jobsBack = null;
function jobsMenu(back, foc) {
  const s = G.save, items = [];
  jobsBack = back;
  const mine = JOBS.filter(j => s.level >= j.lvl).sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || a.lvl - b.lvl);
  for (const j of mine) {
    const it = { label: j.name, dis: !!jobLock(j) || !!G.mission || !!G.route, action: () => startJob(j.id), sub: () => jobLock(j) || TIER_NAME[j.tier] + ' · ' + j.desc + ' (DONE ' + (s.jobs[j.id] || 0) + 'x)' };
    items.push(it);
  }
  const bank = jobInfo('bank');
  if (s.level >= bank.lvl && s.cred >= bank.cred && !s.drill) items.push({ label: 'BUY THE DRILL FROM ' + NAMES.fixer + '  ' + fmt$(DRILL_PRICE), sub: 'YOU NEED IT FOR THE BANK JOB. YOU KEEP IT.', cls: 'alt', action: () => buy(DRILL_PRICE, () => { s.drill = true; }, () => jobsMenu(back, items.length)) });
  // side routes: not jobs (no cool-off, no bonus), just a marked route
  items.push({ label: 'SALES ROUTE', sub: () => salesLock() || 'HIT EVERY BUYER CORNER IN TOWN, NEAREST FIRST. BUYERS COME OUT FOR YOU DAY OR NIGHT', dis: !!salesLock(), action: () => startRoute(startSales) });
  items.push({ label: 'ROBBERY SPREE', sub: () => spreeLock() || '4 SPOTS TO ROB, ONE IN EACH HOOD. GO HOME TO LOSE THE HEAT ANY TIME', cls: 'red', dis: !!spreeLock(), action: () => startRoute(startSpree) });
  items.push({ label: 'CALL ' + NAMES.rival, sub: 'TIP HIM OFF FOR CASH, OR PAY HIM TO MAKE YOUR HEAT GO AWAY', cls: 'alt', action: () => handler(() => jobsMenu(back)) });
  const next = JOBS.filter(j => j.lvl > s.level).sort((a, b) => a.lvl - b.lvl)[0];
  const ready = mine.filter(j => !jobLock(j)).length;
  const info = () => { const cool = mine.filter(j => s.cred >= j.cred && jobWait(j)).length; return '<b>' + ready + '</b> OF <b>' + mine.length + '</b> JOBS READY' + (cool ? ' &nbsp; <b style="color:#ffb866">' + cool + ' COOLING OFF</b>' : '') + ' &nbsp; CASH <b>' + fmt$(s.cash) + '</b>'; };
  list(back === homeMenu ? 'JOBS' : 'STREET JOBS', items, back, info(),
    G.mission ? 'YOU\'RE ALREADY ON A JOB: ' + jobInfo(G.mission.def.id).name : (next ? 'NEXT UNLOCK: ' + next.name + ' AT LEVEL ' + next.lvl + '. ' : '') + 'JOBS PAY MORE AS YOU LEVEL UP. DONE JOBS COOL OFF FOR A FEW MINUTES.', foc);
  if (back === homeMenu) jobTabs('street');
  // live countdowns: repaint every second; rebuild when a job comes off cool-off (or a new one goes on)
  const sig = () => mine.map(j => jobLock(j) ? 1 : 0).join('');
  const was = sig(), title = $('listTitle').textContent;
  clearInterval(jobsTick);
  jobsTick = setInterval(() => {
    if (curScreen() !== 'list' || $('listTitle').textContent !== title || jobsBack !== back) { clearInterval(jobsTick); jobsTick = null; return; }
    if (sig() !== was) { G.keepTabs = false; jobsMenu(back); return; }
    refresh('listMenu'); $('listInfo').innerHTML = info();
  }, 1000);
}
function startRoute(fn) {
  if (G.mission || G.route) return;
  clearOpp(); hideScreens();
  if (atHome()) leaveHome(); else startPlay();
  fn();
}
// the end of a route: what you sold / robbed, and the total
G.onRouteEnd = res => {
  writeSave(G.inside ? null : { x: G.player.x, z: G.player.z, a: G.player.a });
  G.mode = 'over'; releaseLock(); hideTouch();
  show('result');
  $('resTitle').textContent = res.title; $('resTitle').className = 'endTitle ' + (res.gold ? 'gold' : 'orange');
  $('resMsg').textContent = res.name;
  $('resStats').innerHTML = res.rows.map(r => row(r[0], r[1])).join('');
  menu('resMenu', [{ label: 'KEEP PLAYING', action: startPlay }]);
};
function startJob(id) {
  const def = JOB_DEFS[id]; if (!def || G.mission) return;
  if (G.route) { toast('FINISH YOUR ROUTE FIRST (OR QUIT IT FROM PAUSE)', '#ffd23a'); return; }
  clearOpp();
  const M = { def, id, owned: [], objective: '', stage: 0, t: 0 };
  M.actions = () => def.actions ? def.actions(M) : [];
  M.onEnterCar = c => def.onEnterCar && def.onEnterCar(M, c);
  M.onExitCar = c => def.onExitCar && def.onExitCar(M, c);
  G.mission = M;
  const wasHome = atHome();
  hideScreens();
  if (!wasHome) { G.mode = 'play'; }
  say([['narrator', 'JOB: ' + jobInfo(id).name]].concat(def.brief()), () => {
    if (wasHome) leaveHome(); else startPlay();
    def.start(M);
  });
}
function completeJob(M, res) {
  if (G.mission !== M || M.ended) return;
  M.ended = true;
  const s = G.save, info = jobInfo(M.id);
  if (res.cash) s.cash += res.cash;
  if (res.product) for (const k in res.product) s.product[k] += res.product[k];
  if (res.paintings) s.paintings = (s.paintings || 0) + res.paintings;   // they hang on your trophy wall
  const xp = Math.round(info.xp * (1 + 0.05 * (s.level - 1)));
  addXP(xp); addCred(CRED.job);
  s.jobs[M.id] = (s.jobs[M.id] || 0) + 1;
  if (M.id === 'bank') s.bankT = Date.now(); else { s.jobCd = s.jobCd || {}; s.jobCd[M.id] = Date.now() + JOB_CD[info.tier || 's'] * 1000; }
  Snd.sfx('clear');
  const finish = () => {
    cleanupJob(M); G.mission = null; clearHeat();
    if (G.player.car) G.player.car.v = 0;   // you stay in the driver's seat
    writeSave(G.inside ? null : { x: G.player.x, z: G.player.z, a: G.player.a });
    G.mode = 'over'; releaseLock(); hideTouch();
    show('result');
    // a job you only got part of: orange PARTIAL JOB, with what you missed
    $('resTitle').textContent = res.partial ? 'PARTIAL JOB' : 'JOB DONE'; $('resTitle').className = 'endTitle ' + (res.partial ? 'orange' : 'gold');
    $('resMsg').innerHTML = info.name + (res.partial ? '<br><span class="partWhy">' + res.partial + '</span>' : '');
    const paid = res.paid != null ? res.paid : res.cash;
    $('resStats').innerHTML = row('PAID', paid ? fmt$(paid) : '-') + (res.rows || []).map(r => row(r[0], r[1])).join('') + (res.note ? '<div class="row dim">' + res.note + '</div>' : '') + (res.product ? Object.entries(res.product).map(([k, v]) => row(PRODUCT[k].name, '+' + v)).join('') : '') + row('XP', '+' + xp) + row('STREET CRED', '+' + CRED.job) + row('CASH ON YOU', fmt$(s.cash)) + (signedIn() ? '' : '<div class="row dim">AUTOSAVED ON THIS DEVICE ONLY</div>');
    const items = [{ label: 'KEEP PLAYING', action: startPlay }, { label: 'ANOTHER JOB', cls: 'red', action: () => jobsMenu(() => { show('result'); }) }];
    if (!signedIn()) items.push({ label: 'SIGN IN TO KEEP YOUR SAVE', cls: 'alt', action: () => window.NBScores && window.NBScores.account({ game: GAME_ID, reason: 'SIGN IN SO YOUR GAME FOLLOWS YOU TO EVERY DEVICE. GUEST SAVES LIVE ON THIS DEVICE ONLY.', onClose: startPlay }) });
    menu('resMenu', items);
  };
  if (res.lines && res.lines.length) say(res.lines, finish); else finish();
}
const row = (a, b) => '<div class="row"><span>' + a + '</span><span>' + b + '</span></div>';
function failJob(M, reason, title) {
  if (G.mission !== M || M.ended) return;
  M.ended = true; Snd.sfx('fail');
  G.mode = 'over'; releaseLock(); hideTouch();
  show('result');
  $('resTitle').textContent = title || 'JOB FAILED'; $('resTitle').className = 'endTitle red';
  $('resMsg').textContent = reason;
  $('resStats').innerHTML = row('JOB', jobInfo(M.id).name) + (M.lost ? M.lost : '');
  menu('resMenu', [{ label: 'TRY IT AGAIN', action: () => { endJob(); startJob(M.id); } }, { label: 'FORGET IT', cls: 'red', action: () => { endJob(); startPlay(); } }]);
}
function endJob() {
  const M = G.mission; if (!M) return;
  cleanupJob(M); G.mission = null; resetAfterOver();
}
function resetAfterOver() {
  resetRoom();
  if (G.player.car) { if (G.player.dead) exitCar(true); else G.player.car.v = 0; }
  if (G.player.dead) {
    clearWorld(); clearDecals();
    G.player.dead = false; G.player.hp = hpMax(); G.player.knock = 0; G.player.carHitCd = 0; G.player.m.body.rotation.x = 0; G.player.m.body.position.y = 0; G.player.m.root.visible = true;
    const P = homePlace(G.at || G.save.home); G.player.x = P.x + Math.sin(P.a) * 1.2; G.player.z = P.z + Math.cos(P.a) * 1.2; G.player.a = P.a; G.camYaw = P.a;
  }
}

// ---------------------------------------------------------------- online jobs (laptop at home)
function laptop(foc) {
  const s = G.save, now = Date.now();
  const items = ONLINE.map(o => {
    const lock = s.level < o.lvl, wait = Math.max(0, (s.online[o.id] || 0) - now);
    return { label: o.name, sub: lock ? 'UNLOCKS AT LEVEL ' + o.lvl : wait ? 'READY IN ' + Math.ceil(wait / 60000) + ' MIN' : 'PAYS ' + fmt$(o.pay[0]) + '-' + fmt$(o.pay[1]) + ' STRAIGHT TO YOUR STASH', dis: lock || wait > 0, action: () => runOnline(o) };
  });
  list('JOBS', items, homeMenu, null, 'QUICK JOBS FROM THE COUCH. EACH ONE NEEDS A BREAK BEFORE YOU RUN IT AGAIN.', foc);
  jobTabs('online');
}
function runOnline(o) {
  const s = G.save;
  s.online[o.id] = Date.now() + o.cd * 60000;
  listNote('RUNNING ' + o.name + '...'); Snd.sfx('type');
  setTimeout(() => {
    if (Math.random() < o.fail) { Snd.sfx('deny'); toast(o.name + ' DIDN\'T WORK', '#ff6a6a'); writeSave(); if (G.listTab === 'online' && curScreen() === 'list') { laptop(); listNote('NOBODY BIT. TRY AGAIN LATER.'); } return; }
    const amt = irand(o.pay[0], o.pay[1]) * (1 + 0.03 * (s.level - 1)) | 0;
    const room = stashCap() - s.stash, toStash = Math.min(amt, Math.max(0, room));
    s.stash += toStash; s.cash += amt - toStash;
    addXP(o.xp); addCred(CRED.online);
    Snd.sfx('cash'); writeSave();
    if (G.listTab !== 'online' || curScreen() !== 'list') { toast(o.name + ' PAID ' + fmt$(amt), '#7dff8a'); return; }
    laptop();
    listNote(o.name + ' PAID ' + fmt$(amt) + (amt > toStash ? ' (STASH FULL: ' + fmt$(amt - toStash) + ' IN YOUR POCKET)' : ''));
  }, 1500);
}

// ---------------------------------------------------------------- property + market
function property(back) {
  tickMarkets();
  const s = G.save, m = s.market;
  const trendP = h => { const hi = m.hist[h], a = hi[Math.max(0, hi.length - 7)], b = hi[hi.length - 1]; return Math.round((b / a - 1) * 100); };
  const again = () => property(back);
  // homes column: one card each (buy, or sell what you own)
  const homes = [];
  for (const id in HOMES) {
    const H = HOMES[id]; if (H.free) continue;
    const owned = s.homes[id] != null, price = homePrice(id), lock = s.level < H.lvl, cap = stashCapFor(id);
    if (!owned) homes.push({ label: 'BUY ' + H.name + '  ' + fmt$(price), sub: lock ? 'UNLOCKS AT LEVEL ' + H.lvl : '+' + (cap === Infinity ? 'NO LIMIT' : fmt$(cap)) + ' STASH LIMIT · GARAGE ' + H.garage, dis: lock, action: () => buyHome(id, again) });
    else homes.push({ label: 'SELL ' + H.name + '  +' + fmt$(homeSellPrice(id)), sub: 'YOURS · YOU PAID ' + fmt$(s.homes[id]), cls: 'red', action: () => sellHome(id, again) });
  }
  // businesses column: buy, or upgrade (with what's waiting) on the same card
  const biz = [];
  for (const id in BUSINESSES) {
    const B = BUSINESSES[id], b = s.biz[id], lock = s.level < B.lvl;
    if (!b) { biz.push({ label: 'BUY ' + B.name + '  ' + fmt$(B.price), sub: (lock ? 'UNLOCKS AT LEVEL ' + B.lvl : 'EARNS ' + fmt$(B.rate) + '/HR WHILE YOU\'RE AWAY (UP TO ' + BIZ_CAP_HOURS + ' HRS)') + (B.perk ? ' · PERK: ' + B.perk : ''), dis: lock, action: () => buyBiz(id, again) }); continue; }
    const raided = b.raidUntil > Date.now();
    const st = (raided ? 'CLOSED AFTER A RAID, BACK IN ' + Math.ceil((b.raidUntil - Date.now()) / 60000) + ' MIN' : 'EARNS ' + fmt$(bizRate(id)) + '/HR') + ' · ' + fmt$(bizEarned(id)) + ' WAITING (COLLECT IN PERSON)';
    if (b.up < 2) biz.push({ label: 'UPGRADE ' + B.name + '  ' + fmt$(bizUpCost(id)), sub: 'YOURS · ' + st + ' · +50% EARNINGS', cls: 'alt', action: () => buy(bizUpCost(id), () => { collectFirst(id); b.up++; }, again) });
    else biz.push({ label: B.name, sub: 'YOURS · FULLY UPGRADED · ' + st, dis: true });
  }
  const wasMk = curScreen() === 'market';
  show('market');
  // hourly earnings across your businesses, on the right of the same line
  const perHr = Object.keys(s.biz || {}).filter(id => BUSINESSES[id] && !(s.biz[id].raidUntil > Date.now())).reduce((n, id) => n + bizRate(id), 0);   // a raided place earns nothing while it's closed
  $('mkInfo').innerHTML = '<span>CASH <b>' + fmt$(s.cash) + '</b> &nbsp; STASH <b>' + fmt$(s.stash) + '</b> &nbsp; LV <b>' + s.level + '</b></span><span>BUSINESSES <b>' + fmt$(perHr) + '/HR</b></span>';
  // the ticker: home prices, corner prices per hood, then the news. Written twice so it loops without a seam.
  const up = v => v >= 0 ? '<b class="up">▲ +' + v + '%</b>' : '<b class="dn">▼ ' + v + '%</b>';
  const parts = HOODS.map(h => '<span>' + HOOD_SHORT[h] + ' <i class="k">HOMES</i> ' + up(trendP(h)) + DRUG_KEYS.filter(drugOpen).map(k => ' <i class="k">' + PRODUCT[k].name + '</i> ' + fmt$(sellPrice(k, h))).join('') + '</span>')
    .concat(m.news.slice(0, 4).map(n => '<span><b class="' + (n.up ? 'up' : 'dn') + '">' + (n.up ? '▲' : '▼') + '</b> ' + n.msg + '</span>'));
  const html = parts.join('') + parts.join(''), tk = $('mkTick');
  if (tk.dataset.h !== html) { tk.dataset.h = html; tk.innerHTML = html; tk.style.setProperty('--dur', Math.max(25, Math.round(tk.textContent.length * 0.11)) + 's'); }
  const again2 = wasMk, fh = again2 ? Math.min(focOf('mkHomes'), homes.length - 1) : 0, fb = again2 ? Math.min(focOf('mkBiz'), biz.length - 1) : 0;
  menu('mkHomes', homes, { back, foc: fh }); menu('mkBiz', biz, { back, foc: fb });
  menu('mkMenu', [{ label: 'BACK', cls: 'alt', action: back }], { back });
  setLinks('market', { mkHomes: { r: 'mkBiz', d: 'mkMenu' }, mkBiz: { l: 'mkHomes', d: 'mkMenu' }, mkMenu: { u: 'mkHomes' } }, 'mkHomes');
  $('mkNote').textContent = 'HOME PRICES MOVE WITH THE MARKET. BUY LOW, SELL HIGH. CORNER PRICES ARE WHAT BUYERS PAY IN EACH HOOD.';
}
function collectFirst(id) { const a = bizEarned(id); const b = G.save.biz[id]; b.bank = a; b.last = Date.now(); }
function buyHome(id, again) {
  const s = G.save, H = HOMES[id], price = homePrice(id);
  if (s.level < H.lvl) { toast('UNLOCKS AT LEVEL ' + H.lvl, '#ff6a6a'); Snd.sfx('deny'); return; }
  if (!pay(price)) { toast('NOT ENOUGH MONEY (CASH + STASH)', '#ff6a6a'); Snd.sfx('deny'); if (again) listNote('NOT ENOUGH MONEY (CASH + STASH)'); return; }
  s.homes[id] = price; gar(id);
  Snd.sfx('clear'); toast('YOU BOUGHT THE ' + H.name + '. ITS GARAGE HOLDS ' + H.garage, '#7dff8a');
  autosave('HOME BOUGHT'); if (again) again();
}
function sellHome(id, again) {
  const s = G.save, price = homeSellPrice(id);
  if (Object.keys(s.homes).length <= 1) { toast('YOU NEED SOMEWHERE TO LIVE', '#ff6a6a'); Snd.sfx('deny'); return; }
  // the stash is shared: if the limits shrink below it, the extra goes in your pocket. The cars move to your other garages.
  delete s.homes[id];
  if (s.home === id || G.at === id) s.home = G.at = ownedHomes()[0];
  if (s.stash > stashCap()) { s.cash += s.stash - stashCap(); s.stash = stashCap(); }
  evictGarage(id);
  if ((s.lost || []).length) toast('SOME CARS HAVE NOWHERE TO GO. DECIDE AT ANY HOME', '#ffd23a');
  s.cash += price; Snd.sfx('cash'); toast('SOLD +' + fmt$(price), '#7dff8a');
  autosave('HOME SOLD'); if (again) again();
}
function buyBiz(id, again) {
  const s = G.save, B = BUSINESSES[id];
  if (s.level < B.lvl) { toast('UNLOCKS AT LEVEL ' + B.lvl, '#ff6a6a'); Snd.sfx('deny'); return; }
  if (heatLevel() >= 1 && !again) { toast('LOSE THE HEAT FIRST', '#ff6a6a'); Snd.sfx('deny'); return; }
  if (!pay(B.price)) { toast('NOT ENOUGH MONEY (CASH + STASH)', '#ff6a6a'); Snd.sfx('deny'); return; }
  s.biz[id] = { up: 0, last: Date.now(), bank: 0, paid: B.price };
  Snd.sfx('clear'); toast('YOU OWN ' + theName(B.name) + '. COME BACK TO COLLECT', '#7dff8a');
  autosave('BUSINESS BOUGHT'); if (again) again();
}
function collectAt(id) {
  const amt = collectBiz(id);
  if (amt <= 0) { toast('NOTHING TO COLLECT YET', '#bbbbbb'); return; }
  Snd.sfx('cash'); toast('COLLECTED +' + fmt$(amt), '#7dff8a');
  autosave('COLLECTED');
}

// ---------------------------------------------------------------- the handler (informing)
function handler(back) {
  const s = G.save, now = Date.now(), tipWait = Math.max(0, (s.tipT || 0) - now), fixWait = Math.max(0, (s.fixT || 0) - now);
  const tipPay = Math.round(250 * (1 + 0.1 * (s.level - 1)) / 10) * 10;
  list('CALL ' + NAMES.rival, [
    { label: 'TIP HIM OFF  +' + fmt$(tipPay), sub: tipWait ? 'HE\'S STILL WORKING THE LAST ONE. ' + Math.ceil(tipWait / 60000) + ' MIN' : 'STREET CRED ' + CRED.tip + ', HIS TRUST +10', dis: tipWait > 0, action: () => {
      s.cash += tipPay; s.copTrust = Math.min(100, s.copTrust + 10); s.tipT = Date.now() + 5 * 60000; addCred(CRED.tip);
      Snd.sfx('cash'); writeSave();
      say([['rival', pick(['Good. Keep your head down.', 'That\'ll do. For now.', 'You\'re useful. Don\'t get cocky.'])]], () => handler(back));
    } },
    // he covers you for a while: your stars are gone, no new heat builds and the cops stay away. Killing a cop ends it.
    ...[[30, 0], [45, 500], [60, 1000]].map(([sec, cost]) => ({
      label: 'COVER ME FOR ' + (sec === 60 ? '1 MINUTE' : sec + ' SECONDS') + (cost ? '  ' + fmt$(cost) : ''),
      sub: G.coverT > 0 ? 'HE\'S ALREADY COVERING YOU' : s.copTrust < 10 ? 'HE DOESN\'T TRUST YOU ENOUGH YET' : fixWait ? 'NOT AGAIN SO SOON. ' + Math.ceil(fixWait / 60000) + ' MIN' : 'NO HEAT, NO COPS. STREET CRED ' + CRED.fix + ', USES 10 OF HIS TRUST',
      dis: G.coverT > 0 || s.copTrust < 10 || fixWait > 0,
      action: () => {
        if (cost && !pay(cost)) { Snd.sfx('deny'); listNote('NOT ENOUGH MONEY (CASH + STASH)'); return; }
        s.copTrust -= 10; s.fixT = Date.now() + (sec + 600) * 1000; addCred(CRED.fix); startCover(sec);
        if (cost) Snd.sfx('cash');
        writeSave(); say([['rival', pick(['Fine. Your description just got "lost". You\'ve got ' + sec + ' seconds.', 'Every cop in the area just got a better call. ' + sec + ' seconds. Don\'t waste it.'])]], () => handler(back));
      },
    })),
  ], back, NAMES.rival + '\'S TRUST <b>' + s.copTrust + '</b> &nbsp; YOUR STREET CRED <b style="color:' + credBand().col + '">' + Math.round(s.cred) + ' ' + credBand().name + '</b>',
  'INFORMING PAYS, BUT EVERY TIP COSTS YOU STREET CRED. WITH 20+ TRUST HE CAN GET YOU OUT OF A BUST.');
}

// ---------------------------------------------------------------- phone (in the streets)
// one switch for the silencer on every gun it fits (you keep it either way)
function toggleSilencer() {
  const s = G.save; s.silOff = !s.silOff; Snd.sfx('click');
  toast(s.silOff ? 'SILENCER OFF: PISTOL + SMG ARE LOUD' : 'SILENCER ON: PISTOL + SMG ARE QUIET', s.silOff ? '#ffb866' : '#7dff8a');
  writeSave();
}
function phone() {
  G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks(); Snd.setEngine(false); Snd.setSiren(0, 0);
  const s = G.save;
  list('PHONE', [
    { label: 'STREET JOBS', cls: 'red', action: () => jobsMenu(phone) },
    { label: 'MAP', action: () => mapScreen(phone) },
    { label: 'EAT A SNACK (' + snackCount() + ')', action: () => snackBag(phone) },
    { label: 'PROPERTY + MARKET', action: () => property(phone) },
    ...(s.silencer ? [{ label: 'SILENCER: ' + (s.silOff ? 'OFF' : 'ON'), sub: 'PISTOL + SMG. TAP TO TURN IT ' + (s.silOff ? 'ON' : 'OFF'), action: () => { toggleSilencer(); phone(); } }] : []),
    { label: 'CLOSE', cls: 'alt', action: resume },
  ], resume,
  'LV <b>' + s.level + ' ' + rankName() + '</b> (' + s.xp + '/' + xpFor(s.level) + ' XP) &nbsp; CASH <b>' + fmt$(s.cash) + '</b> &nbsp; STASH <b>' + fmt$(s.stash) + '</b><br>STREET CRED <b style="color:' + credBand().col + '">' + Math.round(s.cred) + ' ' + credBand().name + '</b>' + (soldText() ? '<br>LIFETIME SOLD <b>' + soldText() + '</b>' : ''),
  'ONLINE JOBS, STASH AND THE SHOP ARE AT HOME. CALL ' + NAMES.rival + ' FROM STREET JOBS.', 0, true, true);
}

const HOOD_SHORT = HOOD_NAME;
// ---------------------------------------------------------------- food, snacks, the hospital
const hpTxt = () => 'HEALTH <b>' + Math.ceil(G.player.hp) + '/100</b> &nbsp; CASH <b>' + fmt$(G.save.cash) + '</b>';
function stopForMenu() { G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks(); Snd.setEngine(false); }
function heal(n) { G.player.hp = Math.min(hpMax(), G.player.hp + n); }
function foodMenu(k, foc = 0) {
  stopForMenu();
  const full = G.player.hp >= hpMax();
  const items = FOOD[k].map((f, i) => ({ label: f.name + '  ' + fmt$(f.price), sub: '+' + f.hp + ' HEALTH', dis: full, action: () => {
    if (!pay(f.price)) { Snd.sfx('deny'); listNote('NOT ENOUGH CASH'); return; }
    heal(f.hp); Snd.sfx('cash'); foodMenu(k, i); listNote('YOU ATE THE ' + f.name + '. +' + f.hp + ' HEALTH');
  } }));
  list('ORDER FOOD', items, resume, hpTxt(), full ? 'YOU\'RE FULL. HEALTH IS AT 100.' : 'ORDER AS MUCH AS YOU WANT. HEALTH STOPS AT 100.', foc);
}
const snackCount = () => Object.values(G.save.snacks || {}).reduce((a, b) => a + b, 0);
function snackShop(foc = 0, vend = false) {   // vend = from a vending machine: the same snacks, $2 more
  stopForMenu();
  const s = G.save, n = snackCount(), cost = S => S.price + (vend ? VEND_UP : 0);
  const items = Object.entries(SNACKS).map(([id, S], i) => ({ label: S.name + '  ' + fmt$(cost(S)), sub: '+' + S.hp + ' HEALTH · YOU HAVE ' + (s.snacks[id] || 0), dis: n >= SNACK_MAX, action: () => {
    if (!pay(cost(S))) { Snd.sfx('deny'); listNote('NOT ENOUGH CASH'); return; }
    s.snacks[id] = (s.snacks[id] || 0) + 1; Snd.sfx('cash'); writeSave(); snackShop(i, vend);
  } }));
  list(vend ? 'VENDING MACHINE' : 'SNACKS', items, resume, 'YOU\'RE CARRYING <b>' + n + '/' + SNACK_MAX + '</b> SNACKS &nbsp; CASH <b>' + fmt$(s.cash) + '</b>', n >= SNACK_MAX ? 'YOUR POCKETS ARE FULL.' : 'SNACKS STAY WITH YOU. EAT THEM ANY TIME FROM THE PHONE OR PAUSE MENU.', foc);
}
function snackBag(back, foc = 0) {
  stopForMenu();
  const s = G.save, full = G.player.hp >= hpMax(), items = [];
  for (const [id, S] of Object.entries(SNACKS)) if (s.snacks[id] > 0) items.push({ label: 'EAT ' + S.name + ' (' + s.snacks[id] + ')', sub: '+' + S.hp + ' HEALTH', dis: full, action: () => {
    s.snacks[id]--; heal(S.hp); Snd.sfx('select'); writeSave(); snackBag(back, items.length > 1 ? Math.min(foc, items.length - 1) : 0);
  } });
  if (!items.length) items.push({ label: 'NO SNACKS. BUY THEM AT ANY DAY N NITE OR VENDING MACHINE', dis: true });
  list('SNACKS', items, back, hpTxt(), full ? 'YOU\'RE AT FULL HEALTH.' : 'YOU CARRY UP TO ' + SNACK_MAX + '. BUY MORE AT ANY DAY N NITE (PUT YOUR GUN AWAY AT THE COUNTER).', foc);
}
function hospital() {
  stopForMenu();
  const hurt = G.player.hp < hpMax();
  list('HOSPITAL', [{ label: 'PAY FOR A VISIT  ' + fmt$(HOSPITAL_PRICE), sub: 'HEALS YOU ALL THE WAY', dis: !hurt, action: () => {
    if (!pay(HOSPITAL_PRICE)) { Snd.sfx('deny'); listNote('NOT ENOUGH CASH'); return; }
    G.player.hp = hpMax(); Snd.sfx('cash'); hospital(); listNote('ALL PATCHED UP.');
  } }], resume, hpTxt(), hurt ? '"HAVE A SEAT. THE DOCTOR WILL SEE YOU."' : '"YOU LOOK FINE TO ME."');
}

// the full map. It opens on you, at a size you can read, and it moves: drag it (finger or mouse), or push the cursor
// against an edge (mouse, controller, keyboard). Tap / click / Cross drops your marker; tap it again to remove it.
// Zoom: pinch, the + / - buttons, mouse wheel, + / - keys, L1 / R1. X, Circle or Esc closes it.
let mapBack = null;
const MV = { x: 0, z: 0, k: 1, ptrs: new Map(), moved: 0, mx: null, my: null, hint: 0 };
function mapScreen(back) {
  mapBack = back;
  const pl = G.player, I = G.inside, at = I ? (I.home ? homePlace(I.home) : I.place.out || I.place) : pl.car || pl;
  G.mapCur = { x: at.x, z: at.z, on: G.dev === 'pad' };
  MV.x = at.x; MV.z = at.z; MV.k = mapZooms().read; MV.ptrs.clear(); MV.mx = null; MV.hint = 5; clampMap(MV);
  show('mapScr'); mapKey(); mapOpenT = performance.now(); drawBigMap($('bigMap'), MV);
  $('mapHint').textContent = G.dev === 'touch' ? 'DRAG TO MOVE · TAP TO DROP A MARKER' : G.dev === 'pad' ? 'L STICK MOVES · CROSS DROPS A MARKER · L1 / R1 ZOOM · CIRCLE CLOSES' : 'DRAG OR PUSH AN EDGE TO MOVE · CLICK TO DROP A MARKER · WHEEL ZOOMS · ESC CLOSES';
}
function mapZoom(f, px = window.innerWidth / 2, py = window.innerHeight / 2) {   // zoom around a point on the screen
  const [wx, wz] = mapToWorld(MV, px, py); MV.k *= f; clampMap(MV);
  const [nx, nz] = mapToWorld(MV, px, py); MV.x += wx - nx; MV.z += wz - nz; clampMap(MV);
}
function setPin(x, z) {
  if (G.pin) { R.scene.remove(G.pin.m); G.pin = null; }
  if (x == null) return;
  const m = makeMarker(0xff4adf); m.position.set(x, 0, z); R.scene.add(m); G.pin = { x, z, m };
}
function pinAt(x, z) {   // drop a marker, or pick it back up if you tapped on it
  if (G.pin && dist2(G.pin.x, G.pin.z, x, z) < 22 * 22) { setPin(null); Snd.sfx('back'); toast('MARKER REMOVED', '#ff4adf'); }
  else { setPin(x, z); Snd.sfx('select'); toast('MARKER SET', '#ff4adf'); }
}
function mapTick(dt) {
  const e = takeMenu(), cv = $('bigMap'), W = window.innerWidth, H = window.innerHeight, C = G.mapCur;
  MV.hint -= dt; $('mapHint').style.opacity = Math.max(0, Math.min(1, MV.hint));
  // controller + keyboard: a cursor, and the map follows when it gets near an edge
  if (G.dev !== 'touch') {
    const mx = Math.max(-1, Math.min(1, In.mx + In.arrowX)), my = Math.max(-1, Math.min(1, -In.my + In.arrowY)), pad = In.pad.prev || [];
    if (mx || my) {
      if (!C.on) { C.on = true; C.x = MV.x; C.z = MV.z; }
      MV.mx = null; C.x += mx * 260 * dt / MV.k; C.z += my * 260 * dt / MV.k;
      const [ax, az] = mapToWorld(MV, 14, 14), [bx, bz] = mapToWorld(MV, W - 14, H - 38), ex = W * 0.24 / MV.k, ez = H * 0.26 / MV.k;
      if (C.x < ax + ex) MV.x -= ax + ex - C.x; if (C.x > bx - ex) MV.x += C.x - bx + ex; if (C.z < az + ez) MV.z -= az + ez - C.z; if (C.z > bz - ez) MV.z += C.z - bz + ez;
      clampMap(MV);
      const [cx0, cz0] = mapToWorld(MV, 14, 14), [cx1, cz1] = mapToWorld(MV, W - 14, H - 38); C.x = Math.max(cx0, Math.min(cx1, C.x)); C.z = Math.max(cz0, Math.min(cz1, C.z));
    }
    const zin = In.keys.Equal || In.keys.NumpadAdd || (G.dev === 'pad' && pad[5]), zout = In.keys.Minus || In.keys.NumpadSubtract || (G.dev === 'pad' && pad[4]);
    if (zin || zout) { const [px, py] = C.on ? worldToMap(MV, C.x, C.z) : [W / 2, H / 2]; mapZoom(Math.exp((zin ? 1 : -1) * 1.6 * dt), px, py); }
    // the mouse near an edge slides the map that way
    if (MV.mx != null && !MV.ptrs.size) {
      const ed = Math.min(W, H) * 0.1, f = (v, n) => v < ed ? -(1 - v / ed) : v > n - ed ? 1 - (n - v) / ed : 0, sx = f(MV.mx, W), sy = f(MV.my, H);
      if (sx || sy) { MV.x += sx * 520 * dt / MV.k; MV.z += sy * 520 * dt / MV.k; clampMap(MV); }
    }
  }
  if (e.ok && C.on && performance.now() - mapOpenT > 250) pinAt(C.x, C.z);
  if (e.back && mapBack) { closeMap(); return; }
  drawBigMap(cv, MV);
}
function closeMap() { Snd.sfx('back'); MV.ptrs.clear(); MV.mx = null; if (mapBack) mapBack(); }
let mapOpenT = 0;
function initMapTap() {
  const cv = $('bigMap'), P = MV.ptrs, two = () => { const [a, b] = [...P.values()]; return [Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2]; };
  cv.addEventListener('pointerdown', e => {
    if (curScreen() !== 'mapScr') return;
    e.preventDefault(); if (P.size >= 2) return;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
    P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 1) MV.moved = 0; else MV.moved = 99;
  });
  cv.addEventListener('pointermove', e => {
    if (curScreen() !== 'mapScr') return;
    if (e.pointerType === 'mouse') { MV.mx = e.clientX; MV.my = e.clientY; if (G.mapCur && (e.movementX || e.movementY)) G.mapCur.on = false; }
    const p = P.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (P.size === 2) { const [d0] = two(); p.x = e.clientX; p.y = e.clientY; const [d1, mx, my] = two(); if (d0 > 10) mapZoom(d1 / d0, mx, my); MV.x -= dx / 2 / MV.k; MV.z -= dy / 2 / MV.k; clampMap(MV); return; }
    MV.moved += Math.hypot(dx, dy); p.x = e.clientX; p.y = e.clientY;
    if (MV.moved > 8) { MV.x -= dx / MV.k; MV.z -= dy / MV.k; clampMap(MV); }
  });
  const up = e => { const had = P.delete(e.pointerId); if (had && e.type === 'pointerup' && !P.size && MV.moved <= 8 && curScreen() === 'mapScr' && performance.now() - mapOpenT > 250) { const [x, z] = mapToWorld(MV, e.clientX, e.clientY); pinAt(x, z); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') MV.mx = null; });
  cv.addEventListener('wheel', e => { if (curScreen() !== 'mapScr') return; e.preventDefault(); mapZoom(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY); }, { passive: false });
  const btn = (id, f) => $(id).addEventListener('click', e => { e.preventDefault(); if (curScreen() === 'mapScr' && performance.now() - mapOpenT > 250) f(); });
  btn('mapX', closeMap); btn('mapIn', () => mapZoom(1.35)); btn('mapOut', () => mapZoom(1 / 1.35));
}

// ---------------------------------------------------------------- crossed over (Street Cred hit 0)
function crossedOver() {
  G.pendingCrossed = false;
  G.mode = 'paused'; releaseLock(); hideTouch();
  list('YOU\'VE CROSSED OVER', [
    { label: 'SWITCH SIDES', sub: 'COMING SOON: THE COP SIDE ISN\'T BUILT YET', dis: true },
    { label: 'STAY AND BUILD IT BACK', cls: 'red', action: resume },
  ], resume, 'STREET CRED <b style="color:#a060ff">0</b>', 'NO CRIMINAL IN ' + NAMES.city + ' TRUSTS YOU. CREWS WON\'T WORK WITH YOU, DEALERS WON\'T SELL, AND PEOPLE ARE COMING FOR YOU. JOBS AND CRIMES BUILD YOUR CRED BACK.', 1, true);
}
// RAT: every few minutes the crews send people after you
function hitSquads(dt) {
  if (G.save.cred >= 25 || G.inside || G.mission || G.player.dead) { squadT = Math.max(squadT, 90); return; }
  squadT -= dt; if (squadT > 0) return;
  squadT = rand(150, 260);
  const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z;
  let n = 0;
  for (let k = 0; k < 30 && n < 3; k++) {
    const l = pick(CITY.loops), c = l[irand(0, 3)], d = dist(c[0], c[1], px, pz);
    if (d < 35 || d > 70) continue;
    const g = addPerson('gang', c[0] + rand(-1, 1), c[1] + rand(-1, 1), GANG_LOOK(), { weapon: 'pistol', cash: irand(30, 90) });
    g.enemy = true; g.aggro = true; n++;
  }
  if (n) { toast('THE CREWS SENT PEOPLE FOR YOU', '#ff3a3a'); Snd.sfx('alarm'); }
}

// ---------------------------------------------------------------- saving
function autosave(why) {
  if (G.mission) return;
  writeSave(G.player && !G.player.car && !G.inside && G.mode === 'play' ? { x: G.player.x, z: G.player.z, a: G.player.a } : null);
  toast('AUTOSAVED' + (why ? ': ' + why : ''), '#a8c8ff');
  if (!signedIn()) toast('SAVED ON THIS DEVICE ONLY. SIGN IN TO KEEP IT', '#bbbbbb');
}

// ---------------------------------------------------------------- pause
function pause() {
  G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks();
  Snd.setEngine(false); Snd.setSiren(0, 0);
  show('pause');
  const canSave = !G.mission && heatLevel() === 0 && !G.player.car && (!G.inside || atHome());
  const items = [
    { label: 'RESUME', action: resume },
    { label: 'SAVE GAME', sub: G.mission ? 'NOT DURING A JOB' : G.inside && !atHome() ? 'NOT INSIDE A STORE' : heatLevel() ? 'LOSE THE HEAT FIRST' : G.player.car ? 'GET OUT OF THE CAR FIRST' : '', dis: !canSave, action: () => { writeSave(G.inside ? null : { x: G.player.x, z: G.player.z, a: G.player.a }); $('pauseNote').textContent = 'GAME SAVED' + (signedIn() ? '' : ' (THIS DEVICE ONLY. SIGN IN TO KEEP IT)'); } },
    { label: 'PHONE', action: phone },
  ];
  if (G.mission) items.push({ label: 'QUIT THIS JOB', cls: 'red', action: () => { endJob(); resume(); } });
  if (G.route) { items.push({ label: G.route.kind === 'sales' ? 'SKIP THIS CORNER' : 'SKIP THIS SPOT', action: () => { skipStop(); if (G.route) resume(); } }); items.push({ label: G.route.kind === 'sales' ? 'QUIT THE SALES ROUTE' : 'QUIT THE SPREE', cls: 'red', action: quitRoute }); }
  // music <-> sound fx balance: arrows / left-right step it, tap or drag the bar to set it
  items.push({ wide: false, cls: 'mixRow', label: () => 'MUSIC <i class="mix noclick"><i class="mixFill" style="width:' + ((Snd.mix + 1) * 50) + '%"></i><i class="mixKnob" style="left:' + ((Snd.mix + 1) * 50) + '%"></i></i> SFX', left: () => Snd.setMix(Snd.mix - 0.1), right: () => Snd.setMix(Snd.mix + 0.1) });
  items.push({ wide: false, label: () => 'GRAPHICS: ' + gfxLabel(), left: () => cycleGfx(-1), right: () => cycleGfx(1), action: () => { cycleGfx(1); refresh('pauseMenu'); } });
  items.push({ label: 'QUIT TO TITLE', cls: 'red', action: () => { if (G.mission) endJob(); dropRoute(); titleScreen(); } });
  menu('pauseMenu', items, { back: resume });
  sideIcons('pause', 'pauseMenu', 'pauseIcons', pause, resume);   // account, full screen, sound, gore on the right

  $('pauseNote').textContent = G.mission ? 'JOB: ' + jobInfo(G.mission.id).name : G.route ? (G.route.kind === 'sales' ? 'SALES ROUTE' : 'ROBBERY SPREE') : '';
  $('pauseHelp').innerHTML = helpText();
}
function helpText() {
  if (G.dev === 'touch') return 'LEFT SIDE: DRAG TO MOVE / STEER &nbsp; RIGHT SIDE: DRAG TO LOOK, HOLD TO DRIVE<br>SHOOT AUTO-AIMS. ACTION GETS IN CARS, MUGS, ROBS, SELLS. PHONE BUTTON: JOBS + PROPERTY.';
  if (G.dev === 'pad') return 'L STICK MOVE &nbsp; R STICK LOOK &nbsp; R2 SHOOT (DRIVING: R2 GAS, L2 BRAKE, R1 SHOOT)<br>CROSS ACTION &nbsp; TRIANGLE SWITCH GUN &nbsp; TOUCHPAD PHONE &nbsp; OPTIONS PAUSE';
  return 'WASD MOVE / DRIVE &nbsp; MOUSE LOOK &nbsp; CLICK SHOOT &nbsp; E ACTION &nbsp; Q SWITCH GUN<br>TAB PHONE &nbsp; SPACE HANDBRAKE &nbsp; ESC PAUSE';
}
function resume() { G.mode = 'play'; hideScreens(); if (G.dev === 'key') requestLock(); }
function hideTouch() { $('touch').classList.remove('on'); }

// ---------------------------------------------------------------- wasted / busted (10% of the cash on you; busted also takes your product)
function over(kind) {
  const pl = G.player; if (pl.dead || G.mode !== 'play') return;
  pl.dead = true; clearOpp();
  // you wake up (or get released) at the home closest to where it happened; cars you had out go back to their garages
  const dx = pl.car ? pl.car.x : pl.x, dz = pl.car ? pl.car.z : pl.z;
  G.at = G.save.home = ownedHomes().map(id => [id, homePlace(id)]).sort((a, b) => dist2(a[1].x, a[1].z, dx, dz) - dist2(b[1].x, b[1].z, dx, dz))[0][0];
  returnAllOut(); for (const c of G.cars) c.rec = null;
  if (pl.car) exitCar(true);
  Snd.sfx('fail');
  if (kind === 'wasted') { pl.m.body.rotation.x = -Math.PI / 2; pl.m.body.position.y = 0.15; }
  G.hud.fade = 0.6;
  setTimeout(() => {
    G.hud.fade = 0;
    const s = G.save, lose = Math.floor(s.cash * 0.1);
    const takeHit = () => {
      s.cash -= lose;
      let lost = row(kind === 'wasted' ? 'HOSPITAL BILL' : 'COPS TOOK', '-' + fmt$(lose));
      if (kind === 'busted' && (s.arsenal || []).length) { lost += row('HOT GUNS', 'TAKEN AS EVIDENCE (' + s.arsenal.length + ')'); s.arsenal = []; }
      const held = DRUG_KEYS.filter(k => s.product[k] > 0);
      if (kind === 'busted' && held.length) { lost += row('PRODUCT', 'TAKEN (' + held.map(k => s.product[k] + PRODUCT[k].short + ' ' + PRODUCT[k].name).join(', ') + ')'); for (const k of held) s.product[k] = 0; }
      return lost;
    };
    const bailout = kind === 'busted' && s.copTrust >= 20;
    const finish = lost => {
      lost += routeLostRows().map(r => row(r[0], r[1])).join('');   // a sales route / spree ends here
      writeSave();
      if (G.mission) { const M = G.mission; M.lost = lost; failJob(M, kind === 'wasted' ? 'YOU DIED. THE STASH AT HOME IS SAFE.' : 'BUSTED. THE STASH AT HOME IS SAFE.', kind === 'wasted' ? 'WASTED' : 'BUSTED'); return; }
      G.mode = 'over'; releaseLock(); hideTouch();
      show('result');
      $('resTitle').textContent = kind === 'wasted' ? 'WASTED' : 'BUSTED'; $('resTitle').className = 'endTitle red';
      $('resMsg').textContent = kind === 'wasted' ? 'YOU WAKE UP AT HOME. THE STASH IS SAFE.' : 'A NIGHT IN A CELL. THE STASH AT HOME IS SAFE.';
      $('resStats').innerHTML = lost + row('HEAT', 'CLEARED');
      menu('resMenu', [{ label: 'BACK HOME', action: () => { resetAfterOver(); homeMenu(); } }]);
    };
    if (bailout) {
      G.mode = 'over'; releaseLock(); hideTouch();
      show('result');
      $('resTitle').textContent = 'BUSTED'; $('resTitle').className = 'endTitle red';
      $('resMsg').textContent = NAMES.rival + ' COULD MAKE THIS GO AWAY. FOR A PRICE.';
      $('resStats').innerHTML = row('IF YOU TAKE THE HIT', '-' + fmt$(lose) + ' + PRODUCT') + row('IF YOU CALL HIM', 'STREET CRED ' + CRED.bailout);
      menu('resMenu', [
        { label: 'CALL ' + NAMES.rival, cls: 'alt', action: () => { s.copTrust -= 20; addCred(CRED.bailout); finish(row('BAILED OUT BY', NAMES.rival) + row('STREET CRED', '' + CRED.bailout)); } },
        { label: 'TAKE THE HIT', cls: 'red', action: () => finish(takeHit()) },
      ]);
      return;
    }
    finish(takeHit());
  }, 1600);
}

// ---------------------------------------------------------------- go
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
window.__CR = { G, R, CITY, MX, startJob, jobsMenu, homePlace, enterHome }; window.__SND = Snd;
void THREE; void canPay; void angTo; void listBack;
